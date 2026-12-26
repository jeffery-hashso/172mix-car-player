import UIKit
import WebKit
import AVFoundation
import MediaPlayer
import PhotosUI

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        configureAudioSession()

        let win = UIWindow(frame: UIScreen.main.bounds)
        win.backgroundColor = UIColor(red: 0.027, green: 0.047, blue: 0.094, alpha: 1.0)
        win.rootViewController = CarPlayerViewController()
        win.makeKeyAndVisible()
        window = win
        return true
    }

    private func configureAudioSession() {
        do {
            let s = AVAudioSession.sharedInstance()
            try s.setCategory(.playback, mode: .default, options: [.allowAirPlay, .allowBluetooth, .allowBluetoothA2DP])
            try s.setActive(true)
        } catch {
            print("AVAudioSession error:", error)
        }
    }
}

final class CarPlayerViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, PHPickerViewControllerDelegate {

    private var webView: WKWebView!
    private var savedBrightness: CGFloat = UIScreen.main.brightness

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { false }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.027, green: 0.047, blue: 0.094, alpha: 1.0)
        setupWebView()
        setupRemoteCommands()

        Local172MixServer.shared.start { [weak self] port in
            guard let self = self, let url = URL(string: "http://127.0.0.1:\(port)/") else { return }
            self.webView.load(URLRequest(url: url))
        }
    }

    private func setupWebView() {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        let ucc = WKUserContentController()
        ucc.add(self, name: "macCar")
        cfg.userContentController = ucc

        webView = WKWebView(frame: view.bounds, configuration: cfg)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.027, green: 0.047, blue: 0.094, alpha: 1.0)
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.navigationDelegate = self
        view.addSubview(webView)
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        pushSafeInsets()
    }

    private func pushSafeInsets() {
        let ins = view.safeAreaInsets
        let json = "{\"top\":\(Int(ins.top)),\"right\":\(Int(ins.right)),\"bottom\":\(Int(ins.bottom)),\"left\":\(Int(ins.left)),\"topCutoutCentered\":false,\"isPhone\":true}"
        evalJS("window.__applyNativeSafeInsets && window.__applyNativeSafeInsets(\(json))")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushSafeInsets()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url,
           url.scheme == "about" || url.host == "127.0.0.1" || url.host == "localhost" {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
    }

    // MARK: - JS Bridge
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "macCar", let body = message.body as? [String: Any] else { return }
        let type = body["type"] as? String ?? ""
        switch type {
        case "nowPlaying":
            updateNowPlaying(body)
        case "pickWallpaper":
            openPhotoPicker()
        case "brightness":
            if let b = body["value"] as? Double {
                if b < 0 {
                    UIScreen.main.brightness = savedBrightness
                } else {
                    savedBrightness = UIScreen.main.brightness
                    UIScreen.main.brightness = CGFloat(max(0.05, min(1.0, b)))
                }
            }
        default:
            break
        }
    }

    private func updateNowPlaying(_ info: [String: Any]) {
        var np: [String: Any] = [
            MPMediaItemPropertyTitle: (info["title"] as? String) ?? "172Mix 车机音乐台",
            MPMediaItemPropertyArtist: (info["artist"] as? String) ?? "172Mix DJ",
            MPMediaItemPropertyAlbumTitle: "172Mix 车机音乐台"
        ]
        if let dur = info["duration"] as? Double, dur > 0 { np[MPMediaItemPropertyPlaybackDuration] = dur }
        if let pos = info["position"] as? Double, pos >= 0 { np[MPNowPlayingInfoPropertyElapsedPlaybackTime] = pos }
        let playing = (info["playing"] as? Bool) ?? false
        np[MPNowPlayingInfoPropertyPlaybackRate] = playing ? 1.0 : 0.0
        MPNowPlayingInfoCenter.default().nowPlayingInfo = np
    }

    private func openPhotoPicker() {
        var conf = PHPickerConfiguration()
        conf.filter = .images
        conf.selectionLimit = 1
        let picker = PHPickerViewController(configuration: conf)
        picker.delegate = self
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let item = results.first?.itemProvider, item.canLoadObject(ofClass: UIImage.self) else { return }
        item.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
            guard let self = self, let img = obj as? UIImage else { return }
            let maxDim: CGFloat = 1920
            let scale = min(1.0, maxDim / max(1, max(img.size.width, img.size.height)))
            let targetSize = CGSize(width: img.size.width * scale, height: img.size.height * scale)
            let renderer = UIGraphicsImageRenderer(size: targetSize)
            let scaled = renderer.image { _ in img.draw(in: CGRect(origin: .zero, size: targetSize)) }
            guard let jpeg = scaled.jpegData(compressionQuality: 0.86) else { return }
            let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
            let out = docs.appendingPathComponent("172mix_cache/custom_bg.jpg")
            try? jpeg.write(to: out, options: .atomic)
            let ts = Int(Date().timeIntervalSince1970 * 1000)
            self.evalJS("window.onAndroidWallpaperSaved && window.onAndroidWallpaperSaved(\"/api/wallpaper/custom?t=\(ts)\")")
        }
    }

    // MARK: - Lock Screen / Control Center / CarPlay / AirPods Controls
    private func setupRemoteCommands() {
        let cc = MPRemoteCommandCenter.shared()
        cc.playCommand.isEnabled = true
        cc.playCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.play()")
            return .success
        }
        cc.pauseCommand.isEnabled = true
        cc.pauseCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.pause()")
            return .success
        }
        cc.togglePlayPauseCommand.isEnabled = true
        cc.togglePlayPauseCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.togglePlay()")
            return .success
        }
        cc.nextTrackCommand.isEnabled = true
        cc.nextTrackCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.next()")
            return .success
        }
        cc.previousTrackCommand.isEnabled = true
        cc.previousTrackCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.prev()")
            return .success
        }
        cc.skipForwardCommand.isEnabled = true
        cc.skipForwardCommand.preferredIntervals = [15]
        cc.skipForwardCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.seekDelta(15)")
            return .success
        }
        cc.skipBackwardCommand.isEnabled = true
        cc.skipBackwardCommand.preferredIntervals = [15]
        cc.skipBackwardCommand.addTarget { [weak self] _ in
            self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.seekDelta(-15)")
            return .success
        }
        cc.changePlaybackPositionCommand.isEnabled = true
        cc.changePlaybackPositionCommand.addTarget { [weak self] ev in
            if let pe = ev as? MPChangePlaybackPositionCommandEvent {
                self?.evalJS("window.__172MixMacControl && window.__172MixMacControl.seekTo(\(pe.positionTime))")
                return .success
            }
            return .commandFailed
        }
    }

    private func evalJS(_ js: String) {
        DispatchQueue.main.async {
            self.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}
