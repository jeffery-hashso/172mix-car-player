import Foundation
import Network

/// Embedded pure-Swift local HTTP/1.1 proxy & offline cache server for iOS.
/// Zero third-party dependencies — mirrors server.mjs / Local172MixServer.java so
/// the iOS app runs 100% standalone on iPhone with full offline favorites cache.
final class Local172MixServer {

    static let shared = Local172MixServer()

    private let queue = DispatchQueue(label: "com.mix172.ios.server", qos: .userInitiated, attributes: .concurrent)
    private let stateQueue = DispatchQueue(label: "com.mix172.ios.server.state")
    private var listener: NWListener?
    private(set) var port: UInt16 = 17280

    private let upstream = "https://www.172mix.com"
    private let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1"
    private let session: URLSession

    private let cacheRoot: URL
    private let audioDir: URL
    private let dropsDir: URL
    private let indexFile: URL
    private let favoritesFile: URL
    private let customBgFile: URL

    private var memCache: [String: (val: Data, exp: Date)] = [:]
    private var cachedMeta: [String: [String: Any]] = [:]
    private var downloading: [String: [String: Any]] = [:]
    private var failed: [String: [String: Any]] = [:]
    private var dlQueue: [[String: String]] = []
    private var activeTasks: [String: URLSessionDataTask] = [:]

    private init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 20
        cfg.timeoutIntervalForResource = 300
        session = URLSession(configuration: cfg)

        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
        cacheRoot = docs.appendingPathComponent("172mix_cache", isDirectory: true)
        audioDir = cacheRoot.appendingPathComponent("audio", isDirectory: true)
        dropsDir = cacheRoot.appendingPathComponent("drops", isDirectory: true)
        indexFile = cacheRoot.appendingPathComponent("index.json")
        favoritesFile = cacheRoot.appendingPathComponent("favorites.json")
        customBgFile = cacheRoot.appendingPathComponent("custom_bg.jpg")

        try? FileManager.default.createDirectory(at: audioDir, withIntermediateDirectories: true)
        try? FileManager.default.createDirectory(at: dropsDir, withIntermediateDirectories: true)
        loadCacheIndex()
    }

    func start(completion: ((UInt16) -> Void)? = nil) {
        if listener != nil {
            completion?(port)
            return
        }
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: 17280)!)

        do {
            let l = try NWListener(using: params)
            startListener(l, completion: completion)
        } catch {
            // Fallback to ephemeral port on loopback
            let p2 = NWParameters.tcp
            p2.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: .any)
            if let l2 = try? NWListener(using: p2) {
                startListener(l2, completion: completion)
            }
        }
    }

    private func startListener(_ l: NWListener, completion: ((UInt16) -> Void)?) {
        var didCallback = false
        l.stateUpdateHandler = { [weak self] st in
            guard let self = self else { return }
            if case .ready = st, let p = l.port?.rawValue {
                self.port = p
                if !didCallback {
                    didCallback = true
                    DispatchQueue.main.async { completion?(p) }
                }
            }
        }
        l.newConnectionHandler = { [weak self] conn in
            self?.handleConnection(conn)
        }
        listener = l
        l.start(queue: queue)
    }

    // MARK: - HTTP Connection Handling
    private func handleConnection(_ conn: NWConnection) {
        conn.start(queue: queue)
        readHTTPRequest(conn: conn, buffer: Data())
    }

    private func readHTTPRequest(conn: NWConnection, buffer: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self = self else { conn.cancel(); return }
            if error != nil { conn.cancel(); return }
            var buf = buffer
            if let d = data { buf.append(d) }

            let sep = Data("\r\n\r\n".utf8)
            if let range = buf.range(of: sep) {
                let headData = buf.subdata(in: 0..<range.lowerBound)
                let bodyStart = range.upperBound
                guard let headStr = String(data: headData, encoding: .utf8) else {
                    conn.cancel(); return
                }
                let lines = headStr.components(separatedBy: "\r\n")
                guard let reqLine = lines.first else { conn.cancel(); return }
                let parts = reqLine.split(separator: " ")
                guard parts.count >= 2 else { conn.cancel(); return }
                let method = String(parts[0]).uppercased()
                let rawTarget = String(parts[1])

                var headers: [String: String] = [:]
                for line in lines.dropFirst() {
                    if let idx = line.firstIndex(of: ":") {
                        let k = line[..<idx].trimmingCharacters(in: .whitespaces).lowercased()
                        let v = line[line.index(after: idx)...].trimmingCharacters(in: .whitespaces)
                        headers[k] = v
                    }
                }

                let contentLength = Int(headers["content-length"] ?? "0") ?? 0
                let existingBody = buf.subdata(in: bodyStart..<buf.count)
                if contentLength > 0 && existingBody.count < contentLength && !isComplete {
                    self.readRemainingBody(conn: conn, method: method, target: rawTarget, headers: headers, body: existingBody, expected: min(contentLength, 14 * 1024 * 1024))
                } else {
                    self.routeRequest(conn: conn, method: method, target: rawTarget, headers: headers, body: existingBody)
                }
                return
            }

            if isComplete || buf.count > 128 * 1024 {
                conn.cancel()
            } else {
                self.readHTTPRequest(conn: conn, buffer: buf)
            }
        }
    }

    private func readRemainingBody(conn: NWConnection, method: String, target: String, headers: [String: String], body: Data, expected: Int) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self = self else { conn.cancel(); return }
            if error != nil { conn.cancel(); return }
            var b = body
            if let d = data { b.append(d) }
            if b.count >= expected || isComplete {
                self.routeRequest(conn: conn, method: method, target: target, headers: headers, body: b)
            } else {
                self.readRemainingBody(conn: conn, method: method, target: target, headers: headers, body: b, expected: expected)
            }
        }
    }

    private func sendResponse(conn: NWConnection, status: Int, statusText: String = "OK", contentType: String, extraHeaders: [String: String] = [:], body: Data, headOnly: Bool = false) {
        var hdr = "HTTP/1.1 \(status) \(statusText)\r\n"
        hdr += "Content-Type: \(contentType)\r\n"
        hdr += "Content-Length: \(body.count)\r\n"
        hdr += "Access-Control-Allow-Origin: *\r\n"
        hdr += "Connection: close\r\n"
        for (k, v) in extraHeaders {
            hdr += "\(k): \(v)\r\n"
        }
        hdr += "\r\n"
        var out = Data(hdr.utf8)
        if !headOnly && !body.isEmpty {
            out.append(body)
        }
        conn.send(content: out, completion: .contentProcessed { _ in
            conn.cancel()
        })
    }

    private func sendJSON(conn: NWConnection, obj: Any, status: Int = 200) {
        let data = (try? JSONSerialization.data(withJSONObject: obj, options: [])) ?? Data("{}".utf8)
        sendResponse(conn: conn, status: status, statusText: status == 200 ? "OK" : "Error", contentType: "application/json; charset=utf-8", extraHeaders: ["Cache-Control": "no-store"], body: data)
    }

    // MARK: - Routing
    private func routeRequest(conn: NWConnection, method: String, target: String, headers: [String: String], body: Data) {
        if method == "OPTIONS" {
            sendResponse(conn: conn, status: 204, statusText: "No Content", contentType: "text/plain", extraHeaders: [
                "Access-Control-Allow-Methods": "GET, HEAD, POST, DELETE, OPTIONS",
                "Access-Control-Allow-Headers": "Range, Content-Type"
            ], body: Data())
            return
        }

        guard let comps = URLComponents(string: "http://127.0.0.1\(target)") else {
            sendJSON(conn: conn, obj: ["error": "Bad URL"], status: 400)
            return
        }
        let path = comps.path
        var q: [String: String] = [:]
        for item in comps.queryItems ?? [] {
            q[item.name] = item.value ?? ""
        }

        if path == "/api/genres" {
            sendJSON(conn: conn, obj: ["genres": Self.genreTree, "lanUrls": [], "port": Int(port), "native": false, "ios": true])
            return
        }
        if path == "/api/charts" {
            handleCharts(conn: conn, type: q["type"] ?? "day")
            return
        }
        if path == "/api/genre" {
            handleGenre(conn: conn, slug: q["slug"] ?? "cswq", sort: q["sort"] ?? "new", page: Int(q["page"] ?? "1") ?? 1)
            return
        }
        if path == "/api/search" {
            handleSearch(conn: conn, query: q["q"] ?? "", order: q["order"] ?? "new", page: Int(q["page"] ?? "1") ?? 1)
            return
        }
        if path == "/api/albums" {
            handleAlbums(conn: conn, order: q["order"] ?? "hot", page: Int(q["page"] ?? "1") ?? 1)
            return
        }
        if path == "/api/album" {
            handleAlbumDetail(conn: conn, id: q["id"] ?? "", page: Int(q["page"] ?? "1") ?? 1)
            return
        }
        if path == "/api/track" {
            handleTrack(conn: conn, id: q["id"] ?? "")
            return
        }
        if path == "/api/audio" {
            handleAudio(conn: conn, method: method, id: q["id"] ?? "", urlParam: q["url"] ?? "", rangeHeader: headers["range"])
            return
        }
        if path == "/api/image" {
            handleImage(conn: conn, urlStr: q["url"] ?? "")
            return
        }
        if path == "/api/favorites" {
            handleFavorites(conn: conn, method: method, body: body)
            return
        }
        if path == "/api/cache/status" {
            sendJSON(conn: conn, obj: getCacheStatusDict())
            return
        }
        if path == "/api/cache/download" && method == "POST" {
            let obj = (try? JSONSerialization.jsonObject(with: body) as? [String: Any]) ?? [:]
            let res = enqueueCacheDownload(obj)
            sendJSON(conn: conn, obj: res, status: (res["ok"] as? Bool == true) ? 200 : 400)
            return
        }
        if path == "/api/cache/remove" && method == "POST" {
            let obj = (try? JSONSerialization.jsonObject(with: body) as? [String: Any]) ?? [:]
            sendJSON(conn: conn, obj: removeCache(obj))
            return
        }
        if path == "/api/wallpaper/custom" {
            handleCustomWallpaper(conn: conn, method: method, body: body)
            return
        }
        if path == "/api/drops" {
            handleDrops(conn: conn, method: method, id: q["id"] ?? "", body: body)
            return
        }

        serveStatic(conn: conn, path: path, headOnly: method == "HEAD")
    }

    // MARK: - Static Bundle Files (Bundle.main/www)
    private func serveStatic(conn: NWConnection, path: String, headOnly: Bool) {
        let rel = (path == "/" || path.isEmpty) ? "index.html" : String(path.dropFirst())
        if rel.contains("..") {
            sendResponse(conn: conn, status: 403, statusText: "Forbidden", contentType: "text/plain", body: Data("Forbidden".utf8))
            return
        }
        guard let wwwRoot = Bundle.main.resourceURL?.appendingPathComponent("www") else {
            sendResponse(conn: conn, status: 404, statusText: "Not Found", contentType: "text/plain", body: Data("No www bundle".utf8))
            return
        }
        let fileURL = wwwRoot.appendingPathComponent(rel)
        guard let data = try? Data(contentsOf: fileURL) else {
            sendResponse(conn: conn, status: 404, statusText: "Not Found", contentType: "text/plain", body: Data("Not Found".utf8))
            return
        }
        let mime = guessMime(rel)
        sendResponse(conn: conn, status: 200, contentType: mime, extraHeaders: [
            "Cache-Control": rel.hasSuffix(".html") ? "no-cache" : "public, max-age=3600"
        ], body: data, headOnly: headOnly)
    }

    private func guessMime(_ name: String) -> String {
        let l = name.lowercased()
        if l.hasSuffix(".html") { return "text/html; charset=utf-8" }
        if l.hasSuffix(".css") { return "text/css; charset=utf-8" }
        if l.hasSuffix(".js") || l.hasSuffix(".mjs") { return "application/javascript; charset=utf-8" }
        if l.hasSuffix(".json") { return "application/json; charset=utf-8" }
        if l.hasSuffix(".svg") { return "image/svg+xml" }
        if l.hasSuffix(".png") { return "image/png" }
        if l.hasSuffix(".jpg") || l.hasSuffix(".jpeg") { return "image/jpeg" }
        if l.hasSuffix(".webp") { return "image/webp" }
        return "application/octet-stream"
    }

    // MARK: - Upstream Helpers
    private func fetchUpstreamText(_ urlStr: String, extraHeaders: [String: String] = [:], completion: @escaping (Result<String, Error>) -> Void) {
        guard let url = URL(string: urlStr) else {
            completion(.failure(NSError(domain: "172Mix", code: 400, userInfo: [NSLocalizedDescriptionKey: "Invalid URL"])))
            return
        }
        var req = URLRequest(url: url)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("zh-CN,zh;q=0.9,en;q=0.8", forHTTPHeaderField: "Accept-Language")
        req.setValue(upstream + "/", forHTTPHeaderField: "Referer")
        for (k, v) in extraHeaders { req.setValue(v, forHTTPHeaderField: k) }
        session.dataTask(with: req) { data, resp, err in
            if let err = err { completion(.failure(err)); return }
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode), let data = data else {
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 502
                completion(.failure(NSError(domain: "172Mix", code: code, userInfo: [NSLocalizedDescriptionKey: "HTTP \(code)"])))
                return
            }
            let text = String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self)
            completion(.success(text))
        }.resume()
    }

    private func getMemCache(_ key: String) -> Data? {
        stateQueue.sync {
            guard let hit = memCache[key], hit.exp > Date() else { return nil }
            return hit.val
        }
    }

    private func setMemCache(_ key: String, data: Data, ttl: TimeInterval) {
        stateQueue.async {
            if self.memCache.count > 250 { self.memCache.removeAll() }
            self.memCache[key] = (data, Date().addingTimeInterval(ttl))
        }
    }

    private func absUrl(_ u: String) -> String {
        if u.isEmpty { return "" }
        if u.hasPrefix("http://") || u.hasPrefix("https://") { return u }
        if u.hasPrefix("//") { return "https:" + u }
        return upstream + (u.hasPrefix("/") ? u : "/" + u)
    }

    private func decodeHtml(_ s: String) -> String {
        var r = s
        r = r.replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        r = r.replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"")
            .replacingOccurrences(of: "&#039;", with: "'")
            .replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "&nbsp;", with: " ")
        r = r.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        return r.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func sanitizeId(_ raw: String) -> String {
        let digits = raw.filter { $0.isNumber }
        return String(digits.prefix(20))
    }

    private func regexMatches(_ pattern: String, in text: String) -> [NSTextCheckingResult] {
        guard let re = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else { return [] }
        return re.matches(in: text, range: NSRange(text.startIndex..., in: text))
    }

    private func capture(_ m: NSTextCheckingResult, _ idx: Int, in text: String) -> String {
        guard idx < m.numberOfRanges, let r = Range(m.range(at: idx), in: text) else { return "" }
        return String(text[r])
    }

    private func parseTracksFromHtml(_ html: String) -> ([[String: Any]], Bool) {
        var tracks: [[String: Any]] = []
        var seen = Set<String>()
        let liMatches = regexMatches("<li[^>]*class=\"[^\"]*track-item[^\"]*\"[^>]*>([\\s\\S]*?)</li>", in: html)
        for m in liMatches {
            let block = capture(m, 1, in: html)
            if block.contains("track-title") { continue }
            guard let lm = regexMatches("href=\"https?://(?:www|m)\\.172mix\\.com/play/(\\d+)\"[^>]*?(?:title=\"([^\"]+)\")?[^>]*>([\\s\\S]*?)</a>", in: block).first else { continue }
            let id = capture(lm, 1, in: block)
            if id.isEmpty || seen.contains(id) { continue }
            seen.insert(id)
            let rawTitle = capture(lm, 2, in: block).isEmpty ? capture(lm, 3, in: block) : capture(lm, 2, in: block)
            let name = decodeHtml(rawTitle)
            var date = ""
            if let dm = regexMatches("class=\"[^\"]*track-(?:date|time)[^\"]*\"[^>]*>([\\s\\S]*?)</span>", in: block).first {
                date = decodeHtml(capture(dm, 1, in: block))
            }
            let isHot = block.contains("has-pos") || block.contains("class=\"positioned\"")
            if !name.isEmpty {
                tracks.append(["id": id, "name": name, "date": date, "isHot": isHot, "link": "\(upstream)/play/\(id)"])
            }
        }
        let hasNext = html.range(of: "rel=\"next\"", options: .caseInsensitive) != nil || html.contains("aria-label=\"下一页")
        return (tracks, hasNext)
    }

    // MARK: - API Endpoints
    private func handleCharts(conn: NWConnection, type: String) {
        let t = ["day", "week", "top", "last"].contains(type) ? type : "day"
        let key = "charts:\(t)"
        if let cached = getMemCache(key) {
            sendResponse(conn: conn, status: 200, contentType: "application/json; charset=utf-8", body: cached)
            return
        }
        fetchUpstreamText("\(upstream)/track-medias?type=\(t)", extraHeaders: ["X-Requested-With": "XMLHttpRequest", "Accept": "application/json"]) { res in
            switch res {
            case .failure(let e):
                self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let text):
                let json = (try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]) ?? [:]
                let arr = (json["data"] as? [[String: Any]]) ?? []
                let tracks: [[String: Any]] = arr.compactMap { item in
                    guard let idVal = item["id"] else { return nil }
                    let id = "\(idVal)"
                    let cat = (item["category"] as? [String: Any])?["name"] as? String ?? ""
                    let listens = item["listens"].map { "\($0)" } ?? ""
                    return [
                        "id": id,
                        "name": self.decodeHtml(item["name"] as? String ?? ""),
                        "cover": self.absUrl(item["cover"] as? String ?? ""),
                        "listens": listens,
                        "date": item["created_at"] as? String ?? "",
                        "category": cat,
                        "link": item["link"] as? String ?? "\(self.upstream)/play/\(id)"
                    ]
                }
                let payload: [String: Any] = ["type": t, "tracks": tracks, "hasNext": false]
                if let d = try? JSONSerialization.data(withJSONObject: payload) {
                    self.setMemCache(key, data: d, ttl: 300)
                    self.sendResponse(conn: conn, status: 200, contentType: "application/json; charset=utf-8", body: d)
                }
            }
        }
    }

    private func handleGenre(conn: NWConnection, slug: String, sort: String, page: Int) {
        let safeSlug = slug.filter { $0.isLetter || $0.isNumber || $0 == "_" || $0 == "-" }
        let sSlug = safeSlug.isEmpty ? "cswq" : safeSlug
        let safeSort = ["new", "pos", "week", "month", "year", "down", "fav"].contains(sort) ? sort : "new"
        let safePage = max(1, min(200, page))
        let key = "genre:\(sSlug):\(safeSort):\(safePage)"
        if let cached = getMemCache(key) {
            sendResponse(conn: conn, status: 200, contentType: "application/json; charset=utf-8", body: cached)
            return
        }
        let target: String
        if sSlug == "sole" {
            target = safePage > 1 ? "\(upstream)/ranks/sole/page/\(safePage)" : "\(upstream)/ranks/sole"
        } else {
            let base = safeSort == "new" ? "\(upstream)/genre/\(sSlug)" : "\(upstream)/genre/\(sSlug)/\(safeSort)"
            target = safePage > 1 ? "\(base)/page/\(safePage)" : base
        }
        fetchUpstreamText(target) { res in
            switch res {
            case .failure(let e):
                self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let html):
                var section = html
                if let ms = html.range(of: "class=\"page-tracks\""), let ps = html.range(of: "class=\"pagination-wrap", range: ms.lowerBound..<html.endIndex) {
                    let endIdx = html.range(of: "</nav>", range: ps.lowerBound..<html.endIndex)?.upperBound ?? html.endIndex
                    section = String(html[ms.lowerBound..<endIdx])
                }
                let (tracks, hasNext) = self.parseTracksFromHtml(section)
                let payload: [String: Any] = ["slug": sSlug, "sort": safeSort, "page": safePage, "tracks": tracks, "hasNext": hasNext]
                if let d = try? JSONSerialization.data(withJSONObject: payload) {
                    self.setMemCache(key, data: d, ttl: 180)
                    self.sendResponse(conn: conn, status: 200, contentType: "application/json; charset=utf-8", body: d)
                }
            }
        }
    }

    private func handleSearch(conn: NWConnection, query: String, order: String, page: Int) {
        let q = String(query.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60))
        if q.isEmpty {
            sendJSON(conn: conn, obj: ["query": "", "order": "new", "page": 1, "total": 0, "tracks": [], "hasNext": false])
            return
        }
        let safeOrder = ["new", "listen", "down"].contains(order) ? order : "new"
        let safePage = max(1, min(100, page))
        let enc = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q
        let url = "\(upstream)/searches?query=\(enc)&order=\(safeOrder)&cid=0&page=\(safePage)"
        fetchUpstreamText(url) { res in
            switch res {
            case .failure(let e):
                self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let html):
                var section = html
                if let ms = html.range(of: "class=\"page-tracks search-tracks\""), let me = html.range(of: "</section>", range: ms.lowerBound..<html.endIndex) {
                    section = String(html[ms.lowerBound..<me.upperBound])
                }
                let (tracks, hasNext) = self.parseTracksFromHtml(section)
                self.sendJSON(conn: conn, obj: ["query": q, "order": safeOrder, "page": safePage, "tracks": tracks, "hasNext": hasNext])
            }
        }
    }

    private func handleAlbums(conn: NWConnection, order: String, page: Int) {
        let safeOrder = ["update", "hot", "last"].contains(order) ? order : "hot"
        let safePage = max(1, min(50, page))
        let base = "\(upstream)/album/order-\(safeOrder)"
        let target = safePage > 1 ? "\(base)/page/\(safePage)" : base
        fetchUpstreamText(target) { res in
            switch res {
            case .failure(let e):
                self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let html):
                var albums: [[String: Any]] = []
                let parts = html.components(separatedBy: "class=\"page-albums-item")
                for segFull in parts.dropFirst() {
                    let seg = String(segFull.prefix(5000))
                    guard let idm = self.regexMatches("href=\"https?://www\\.172mix\\.com/album/(\\d+)\"", in: seg).first else { continue }
                    let id = self.capture(idm, 1, in: seg)
                    let title = self.regexMatches("<h3[^>]*class=\"album-title\"[^>]*>[\\s\\S]*?<a[^>]*>([\\s\\S]*?)</a>", in: seg).first.map { self.decodeHtml(self.capture($0, 1, in: seg)) } ?? "DJ专辑 #\(id)"
                    let coverRaw = self.regexMatches("data-src=\"([^\"]+)\"", in: seg).first.map { self.capture($0, 1, in: seg) } ?? ""
                    let date = self.regexMatches("class=\"album-date[^\"]*\"[^>]*>([\\s\\S]*?)</span>", in: seg).first.map { self.decodeHtml(self.capture($0, 1, in: seg)) } ?? ""
                    albums.append(["id": id, "name": title, "cover": coverRaw.isEmpty ? "\(self.upstream)/assets/images/cover.png" : self.absUrl(coverRaw), "date": date, "previewTracks": []])
                }
                let hasNext = html.range(of: "rel=\"next\"", options: .caseInsensitive) != nil
                self.sendJSON(conn: conn, obj: ["order": safeOrder, "page": safePage, "albums": albums, "hasNext": hasNext])
            }
        }
    }

    private func handleAlbumDetail(conn: NWConnection, id: String, page: Int) {
        let safeId = sanitizeId(id)
        if safeId.isEmpty { sendJSON(conn: conn, obj: ["error": "Invalid album id"], status: 400); return }
        let safePage = max(1, min(50, page))
        let target = safePage > 1 ? "\(upstream)/album/\(safeId)/page/\(safePage)" : "\(upstream)/album/\(safeId)"
        fetchUpstreamText(target) { res in
            switch res {
            case .failure(let e):
                self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let html):
                let (tracks, hasNext) = self.parseTracksFromHtml(html)
                self.sendJSON(conn: conn, obj: ["id": safeId, "name": "DJ专辑 #\(safeId)", "page": safePage, "tracks": tracks, "hasNext": hasNext])
            }
        }
    }

    private func resolveTrackDetail(_ id: String, completion: @escaping (Result<[String: Any], Error>) -> Void) {
        let safeId = sanitizeId(id)
        if safeId.isEmpty {
            completion(.failure(NSError(domain: "172Mix", code: 400, userInfo: [NSLocalizedDescriptionKey: "Invalid track id"])))
            return
        }
        let key = "track:\(safeId)"
        if let cached = getMemCache(key), let obj = try? JSONSerialization.jsonObject(with: cached) as? [String: Any] {
            completion(.success(obj))
            return
        }
        fetchUpstreamText("\(upstream)/play/\(safeId)") { res in
            switch res {
            case .failure(let e): completion(.failure(e))
            case .success(let html):
                let srcM = self.regexMatches("src:\\s*\"(https?://[^\"]+\\.(?:m4a|mp3|aac|flac|ogg)[^\"]*)\"", in: html).first
                    ?? self.regexMatches("(?:m4a|mp3):\\s*\"(https?://[^\"]+)\"", in: html).first
                guard let m = srcM else {
                    completion(.failure(NSError(domain: "172Mix", code: 404, userInfo: [NSLocalizedDescriptionKey: "Audio URL not found"])))
                    return
                }
                let audioUrl = self.capture(m, 1, in: html)
                let name = self.regexMatches("var\\s+media\\s*=\\s*\\{[\\s\\S]*?name:\\s*\"([^\"]+)\"", in: html).first.map { self.decodeHtml(self.capture($0, 1, in: html)) } ?? "172Mix #\(safeId)"
                let cat = self.regexMatches("var\\s+media\\s*=\\s*\\{[\\s\\S]*?category:\\s*\"([^\"]*)\"", in: html).first.map { self.decodeHtml(self.capture($0, 1, in: html)) } ?? "DJ舞曲"
                let bitrate = self.regexMatches("音质：([^<]+)<", in: html).first.map { self.decodeHtml(self.capture($0, 1, in: html)) } ?? "320 Kbps"
                let size = self.regexMatches("大小：([^<]+)<", in: html).first.map { self.decodeHtml(self.capture($0, 1, in: html)) } ?? ""
                let date = self.regexMatches("时间：([^<]+)<", in: html).first.map { self.decodeHtml(self.capture($0, 1, in: html)) } ?? ""
                let coverNum = String(format: "%04d", (Int(safeId) ?? 1) % 25 + 1)
                let obj: [String: Any] = [
                    "id": safeId,
                    "name": name,
                    "category": cat,
                    "bitrate": bitrate,
                    "size": size,
                    "date": date,
                    "cover": "\(self.upstream)/storage/images/random/\(coverNum).jpg",
                    "audioUrl": audioUrl,
                    "proxyAudioUrl": "/api/audio?id=\(safeId)"
                ]
                if let d = try? JSONSerialization.data(withJSONObject: obj) {
                    self.setMemCache(key, data: d, ttl: 900)
                }
                completion(.success(obj))
            }
        }
    }

    private func handleTrack(conn: NWConnection, id: String) {
        resolveTrackDetail(id) { res in
            switch res {
            case .failure(let e): self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
            case .success(let obj): self.sendJSON(conn: conn, obj: obj)
            }
        }
    }

    // MARK: - Audio Proxy (Offline-First + Range 206)
    private func handleAudio(conn: NWConnection, method: String, id: String, urlParam: String, rangeHeader: String?) {
        let safeId = sanitizeId(id)
        if !safeId.isEmpty {
            let localFile = audioDir.appendingPathComponent("\(safeId).m4a")
            if FileManager.default.fileExists(atPath: localFile.path),
               let attrs = try? FileManager.default.attributesOfItem(atPath: localFile.path),
               let fileSize = (attrs[.size] as? NSNumber)?.intValue, fileSize > 0 {
                serveLocalAudio(conn: conn, fileURL: localFile, fileSize: fileSize, rangeHeader: rangeHeader, headOnly: method == "HEAD")
                return
            }
        }

        let proceedProxy: (String) -> Void = { targetUrl in
            guard let parsed = URL(string: targetUrl), let host = parsed.host, host.hasSuffix("172mix.com") else {
                self.sendJSON(conn: conn, obj: ["error": "Forbidden audio host"], status: 403)
                return
            }
            var req = URLRequest(url: parsed)
            req.httpMethod = method == "HEAD" ? "HEAD" : "GET"
            req.setValue(self.userAgent, forHTTPHeaderField: "User-Agent")
            req.setValue(self.upstream + "/", forHTTPHeaderField: "Referer")
            req.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
            if let r = rangeHeader { req.setValue(r, forHTTPHeaderField: "Range") }
            self.session.dataTask(with: req) { data, resp, err in
                if err != nil {
                    self.sendJSON(conn: conn, obj: ["error": "Audio stream unavailable"], status: 502)
                    return
                }
                guard let http = resp as? HTTPURLResponse else {
                    self.sendJSON(conn: conn, obj: ["error": "Bad upstream"], status: 502)
                    return
                }
                var extra: [String: String] = [
                    "Accept-Ranges": http.value(forHTTPHeaderField: "Accept-Ranges") ?? "bytes",
                    "Cross-Origin-Resource-Policy": "cross-origin",
                    "X-Cache": "MISS"
                ]
                if let cr = http.value(forHTTPHeaderField: "Content-Range") { extra["Content-Range"] = cr }
                let ct = http.value(forHTTPHeaderField: "Content-Type") ?? "audio/mp4"
                let statusText = http.statusCode == 206 ? "Partial Content" : "OK"
                self.sendResponse(conn: conn, status: http.statusCode, statusText: statusText, contentType: ct, extraHeaders: extra, body: data ?? Data(), headOnly: method == "HEAD")
            }.resume()
        }

        if !urlParam.isEmpty {
            proceedProxy(urlParam)
        } else {
            resolveTrackDetail(safeId) { res in
                switch res {
                case .failure(let e): self.sendJSON(conn: conn, obj: ["error": e.localizedDescription], status: 502)
                case .success(let obj): proceedProxy(obj["audioUrl"] as? String ?? "")
                }
            }
        }
    }

    private func serveLocalAudio(conn: NWConnection, fileURL: URL, fileSize: Int, rangeHeader: String?, headOnly: Bool) {
        var start = 0
        var end = fileSize - 1
        var status = 200
        var statusText = "OK"
        var extra: [String: String] = ["Accept-Ranges": "bytes", "X-Cache": "HIT", "Cross-Origin-Resource-Policy": "cross-origin"]

        if let rh = rangeHeader, rh.lowercased().hasPrefix("bytes=") {
            let spec = rh.dropFirst(6).trimmingCharacters(in: .whitespaces)
            let parts = spec.split(separator: "-", omittingEmptySubsequences: false)
            if parts.count == 2 {
                if let s = Int(parts[0]) {
                    start = max(0, min(fileSize - 1, s))
                    if let e = Int(parts[1]) { end = min(fileSize - 1, e) }
                } else if let suffix = Int(parts[1]) {
                    start = max(0, fileSize - suffix)
                }
                status = 206
                statusText = "Partial Content"
                extra["Content-Range"] = "bytes \(start)-\(end)/\(fileSize)"
            }
        }

        let len = max(0, end - start + 1)
        var body = Data()
        if !headOnly, let fh = try? FileHandle(forReadingFrom: fileURL) {
            try? fh.seek(toOffset: UInt64(start))
            body = fh.readData(ofLength: len)
            try? fh.close()
        }
        sendResponse(conn: conn, status: status, statusText: statusText, contentType: "audio/mp4", extraHeaders: extra, body: body, headOnly: headOnly)
    }

    private func handleImage(conn: NWConnection, urlStr: String) {
        guard let url = URL(string: urlStr), let host = url.host, host.hasSuffix("172mix.com") else {
            sendResponse(conn: conn, status: 403, statusText: "Forbidden", contentType: "text/plain", body: Data())
            return
        }
        var req = URLRequest(url: url)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue(upstream + "/", forHTTPHeaderField: "Referer")
        session.dataTask(with: req) { data, resp, _ in
            guard let http = resp as? HTTPURLResponse, http.statusCode == 200, let data = data else {
                self.sendResponse(conn: conn, status: 502, statusText: "Bad Gateway", contentType: "text/plain", body: Data())
                return
            }
            let ct = http.value(forHTTPHeaderField: "Content-Type") ?? "image/jpeg"
            self.sendResponse(conn: conn, status: 200, contentType: ct, extraHeaders: ["Cache-Control": "public, max-age=86400"], body: data)
        }.resume()
    }

    // MARK: - Favorites, Wallpaper, Drops, Offline Cache
    private func handleFavorites(conn: NWConnection, method: String, body: Data) {
        if method == "POST" {
            let obj = (try? JSONSerialization.jsonObject(with: body) as? [String: Any]) ?? [:]
            let favs = (obj["favorites"] as? [[String: Any]]) ?? []
            if let d = try? JSONSerialization.data(withJSONObject: ["updatedAt": Int(Date().timeIntervalSince1970 * 1000), "favorites": favs]) {
                try? d.write(to: favoritesFile, options: .atomic)
            }
            sendJSON(conn: conn, obj: ["ok": true, "count": favs.count])
            return
        }
        var favs: [[String: Any]] = []
        if let d = try? Data(contentsOf: favoritesFile), let obj = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
            favs = (obj["favorites"] as? [[String: Any]]) ?? []
        }
        sendJSON(conn: conn, obj: ["favorites": favs])
    }

    private func handleCustomWallpaper(conn: NWConnection, method: String, body: Data) {
        if method == "POST" {
            guard body.count > 12 else { sendJSON(conn: conn, obj: ["ok": false, "error": "Empty image"], status: 400); return }
            try? body.write(to: customBgFile, options: .atomic)
            let ts = Int(Date().timeIntervalSince1970 * 1000)
            sendJSON(conn: conn, obj: ["ok": true, "size": body.count, "url": "/api/wallpaper/custom?t=\(ts)"])
            return
        }
        if method == "DELETE" {
            try? FileManager.default.removeItem(at: customBgFile)
            sendJSON(conn: conn, obj: ["ok": true])
            return
        }
        guard let data = try? Data(contentsOf: customBgFile), !data.isEmpty else {
            sendJSON(conn: conn, obj: ["error": "No custom wallpaper"], status: 404)
            return
        }
        sendResponse(conn: conn, status: 200, contentType: "image/jpeg", extraHeaders: ["Cache-Control": "no-store"], body: data, headOnly: method == "HEAD")
    }

    private func handleDrops(conn: NWConnection, method: String, id: String, body: Data) {
        let safeId = sanitizeId(id)
        if safeId.isEmpty { sendJSON(conn: conn, obj: ["ready": false], status: 400); return }
        let f = dropsDir.appendingPathComponent("\(safeId).json")
        if method == "POST" {
            try? body.write(to: f, options: .atomic)
            sendJSON(conn: conn, obj: ["ok": true, "id": safeId])
            return
        }
        if let d = try? Data(contentsOf: f), !d.isEmpty {
            sendResponse(conn: conn, status: 200, contentType: "application/json; charset=utf-8", body: d)
        } else {
            sendJSON(conn: conn, obj: ["ready": false, "id": safeId])
        }
    }

    private func loadCacheIndex() {
        guard let d = try? Data(contentsOf: indexFile),
              let obj = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let map = obj["cached"] as? [String: [String: Any]] else { return }
        var valid: [String: [String: Any]] = [:]
        for (id, meta) in map {
            let f = audioDir.appendingPathComponent("\(sanitizeId(id)).m4a")
            if FileManager.default.fileExists(atPath: f.path) {
                valid[sanitizeId(id)] = meta
            }
        }
        cachedMeta = valid
    }

    private func saveCacheIndex() {
        let payload: [String: Any] = ["version": 1, "updatedAt": Int(Date().timeIntervalSince1970 * 1000), "cached": cachedMeta]
        if let d = try? JSONSerialization.data(withJSONObject: payload) {
            try? d.write(to: indexFile, options: .atomic)
        }
    }

    private func getCacheStatusDict() -> [String: Any] {
        stateQueue.sync {
            let totalBytes = cachedMeta.values.reduce(0) { $0 + (($1["size"] as? Int) ?? 0) }
            return [
                "cached": cachedMeta,
                "downloading": downloading,
                "failed": failed,
                "totalBytes": totalBytes,
                "active": activeTasks.count,
                "queued": dlQueue.count
            ]
        }
    }

    private func enqueueCacheDownload(_ body: [String: Any]) -> [String: Any] {
        let id = sanitizeId(body["id"] as? String ?? "")
        if id.isEmpty { return ["ok": false, "error": "Invalid id"] }
        return stateQueue.sync {
            if cachedMeta[id] != nil { return ["ok": true, "id": id, "status": "cached"] }
            if downloading[id] != nil { return ["ok": true, "id": id, "status": "downloading"] }
            failed.removeValue(forKey: id)
            downloading[id] = ["percent": 0, "loaded": 0, "total": 0, "queued": true, "name": body["name"] as? String ?? "", "category": body["category"] as? String ?? ""]
            dlQueue.append(["id": id, "name": body["name"] as? String ?? "", "category": body["category"] as? String ?? "", "cover": body["cover"] as? String ?? ""])
            pumpDownloadsLocked()
            return ["ok": true, "id": id, "status": "started"]
        }
    }

    private func pumpDownloadsLocked() {
        while activeTasks.count < 2 && !dlQueue.isEmpty {
            let job = dlQueue.removeFirst()
            let id = job["id"] ?? ""
            downloading[id]?["queued"] = false
            startDownloadJob(job)
        }
    }

    private func startDownloadJob(_ job: [String: String]) {
        let id = job["id"] ?? ""
        resolveTrackDetail(id) { res in
            switch res {
            case .failure(let e):
                self.stateQueue.async {
                    self.downloading.removeValue(forKey: id)
                    self.failed[id] = ["error": e.localizedDescription, "at": Int(Date().timeIntervalSince1970 * 1000)]
                    self.pumpDownloadsLocked()
                }
            case .success(let detail):
                guard let urlStr = detail["audioUrl"] as? String, let url = URL(string: urlStr) else { return }
                var req = URLRequest(url: url)
                req.setValue(self.userAgent, forHTTPHeaderField: "User-Agent")
                req.setValue(self.upstream + "/", forHTTPHeaderField: "Referer")
                let task = self.session.dataTask(with: req) { data, resp, err in
                    self.stateQueue.async {
                        self.activeTasks.removeValue(forKey: id)
                        self.downloading.removeValue(forKey: id)
                        if let data = data, !data.isEmpty, err == nil, let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) {
                            let finalPath = self.audioDir.appendingPathComponent("\(id).m4a")
                            try? data.write(to: finalPath, options: .atomic)
                            self.cachedMeta[id] = [
                                "size": data.count,
                                "cachedAt": Int(Date().timeIntervalSince1970 * 1000),
                                "name": (detail["name"] as? String) ?? (job["name"] ?? ""),
                                "category": (detail["category"] as? String) ?? (job["category"] ?? ""),
                                "cover": (job["cover"]?.isEmpty == false ? job["cover"]! : (detail["cover"] as? String ?? ""))
                            ]
                            self.saveCacheIndex()
                        } else {
                            self.failed[id] = ["error": err?.localizedDescription ?? "download failed", "at": Int(Date().timeIntervalSince1970 * 1000)]
                        }
                        self.pumpDownloadsLocked()
                    }
                }
                self.stateQueue.async {
                    self.activeTasks[id] = task
                    self.downloading[id]?["percent"] = 35
                    task.resume()
                }
            }
        }
    }

    private func removeCache(_ body: [String: Any]) -> [String: Any] {
        stateQueue.sync {
            if (body["all"] as? Bool) == true {
                for (_, t) in activeTasks { t.cancel() }
                activeTasks.removeAll()
                dlQueue.removeAll()
                downloading.removeAll()
                cachedMeta.removeAll()
                failed.removeAll()
                if let files = try? FileManager.default.contentsOfDirectory(at: audioDir, includingPropertiesForKeys: nil) {
                    for f in files { try? FileManager.default.removeItem(at: f) }
                }
                saveCacheIndex()
                return ["ok": true, "removed": "all", "totalBytes": 0]
            }
            let id = sanitizeId(body["id"] as? String ?? "")
            activeTasks[id]?.cancel()
            activeTasks.removeValue(forKey: id)
            dlQueue.removeAll { $0["id"] == id }
            downloading.removeValue(forKey: id)
            cachedMeta.removeValue(forKey: id)
            failed.removeValue(forKey: id)
            try? FileManager.default.removeItem(at: audioDir.appendingPathComponent("\(id).m4a"))
            saveCacheIndex()
            return ["ok": true, "removed": id]
        }
    }

    // Curated 172mix genre tree
    static let genreTree: [[String: Any]] = [
        ["slug": "cswq", "name": "串烧舞曲", "subs": [
            ["slug": "cswq", "name": "全部串烧"], ["slug": "zwcs", "name": "中文串烧"],
            ["slug": "ywcs", "name": "英文串烧"], ["slug": "zycs", "name": "中英串烧"],
            ["slug": "jpcs", "name": "精品串烧"], ["slug": "slcs", "name": "实录串烧"],
            ["slug": "jbcs", "name": "酒吧串烧"]
        ]],
        ["slug": "sole", "name": "独家舞曲", "isRank": true, "subs": [["slug": "sole", "name": "全部独家", "isRank": true]]],
        ["slug": "ygzq", "name": "越鼓专区", "subs": [
            ["slug": "ygzq", "name": "全部越鼓"], ["slug": "LakHouse", "name": "Lak House"],
            ["slug": "prod", "name": "PRODUCER VN"], ["slug": "zwyng", "name": "中文越南鼓"]
        ]],
        ["slug": "zwwq", "name": "中文舞曲", "subs": [
            ["slug": "zwwq", "name": "全部中文"], ["slug": "lak", "name": "LakHouse"],
            ["slug": "proghouse", "name": "Prog House"], ["slug": "electro", "name": "Electro House"],
            ["slug": "ddddd", "name": "中文 Funky"], ["slug": "wxsmg", "name": "无心睡眠鼓"],
            ["slug": "electromelbourne", "name": "ElectroMelbourne"], ["slug": "club", "name": "Dance Club"],
            ["slug": "dissco", "name": "中文的士高"]
        ]],
        ["slug": "house", "name": "电音House", "subs": [
            ["slug": "house", "name": "全部电音"], ["slug": "ElectroHouse", "name": "ElectroHouse"],
            ["slug": "funkyhouse", "name": "FunkyHouse"], ["slug": "mashup", "name": "Mashup"],
            ["slug": "hardstyle", "name": "Hardstyle"], ["slug": "edm", "name": "EDM/Bounce"],
            ["slug": "bigroom", "name": "Bigroom"], ["slug": "techno", "name": "Techno"],
            ["slug": "kaichang", "name": "开场Opening"]
        ]],
        ["slug": "gwwq", "name": "国外舞曲", "subs": [
            ["slug": "gwwq", "name": "全部国外"], ["slug": "melbourne", "name": "Melbourne"],
            ["slug": "clubhouse", "name": "ClubHouse"], ["slug": "prog", "name": "Prog House"],
            ["slug": "deephouse", "name": "DeepHouse"], ["slug": "techhouse", "name": "TechHouse"],
            ["slug": "bass", "name": "BassHouse"], ["slug": "top40", "name": "Top40"]
        ]],
        ["slug": "dj7suo", "name": "Dj7索专区", "subs": [
            ["slug": "dj7suo", "name": "全部Dj7索"], ["slug": "dj7suocs", "name": "私房串烧"],
            ["slug": "Dj7suodq", "name": "独家单曲"], ["slug": "dj7suoxg", "name": "单曲修改"],
            ["slug": "dj7suozl", "name": "收藏整理"]
        ]]
    ]
}
