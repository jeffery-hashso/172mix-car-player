#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <MediaPlayer/MediaPlayer.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <signal.h>

@interface Mix172AppDelegate : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler>
@property (nonatomic, strong) NSWindow *window;
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) NSTask *serverTask;
@property (nonatomic, assign) uint16_t serverPort;
@property (nonatomic, copy) NSString *cacheDirPath;
@property (nonatomic, assign) BOOL isQuitting;
@end

@implementation Mix172AppDelegate

- (BOOL)isPortAvailable:(uint16_t)port {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return NO;
    int yes = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_len = sizeof(addr);
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port);
    addr.sin_addr.s_addr = inet_addr("127.0.0.1");
    int res = bind(fd, (struct sockaddr *)&addr, sizeof(addr));
    close(fd);
    return res == 0;
}

- (uint16_t)findFreePort:(uint16_t)preferred {
    if ([self isPortAvailable:preferred]) return preferred;
    for (uint16_t p = preferred + 1; p <= preferred + 60; p++) {
        if ([self isPortAvailable:p]) return p;
    }
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return preferred;
    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_len = sizeof(addr);
    addr.sin_family = AF_INET;
    addr.sin_port = 0;
    addr.sin_addr.s_addr = inet_addr("127.0.0.1");
    uint16_t outPort = preferred;
    if (bind(fd, (struct sockaddr *)&addr, sizeof(addr)) == 0) {
        socklen_t len = sizeof(addr);
        if (getsockname(fd, (struct sockaddr *)&addr, &len) == 0) {
            outPort = ntohs(addr.sin_port);
        }
    }
    close(fd);
    return outPort;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];

    NSArray<NSURL *> *dirs = [[NSFileManager defaultManager] URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask];
    NSURL *baseDir = dirs.firstObject ?: [NSURL fileURLWithPath:NSHomeDirectory()];
    NSURL *appCacheDir = [baseDir URLByAppendingPathComponent:@"172MixCarPlayer" isDirectory:YES];
    [[NSFileManager defaultManager] createDirectoryAtURL:appCacheDir withIntermediateDirectories:YES attributes:nil error:nil];
    self.cacheDirPath = appCacheDir.path;

    self.serverPort = [self findFreePort:13172];
    [self setupMenuBar];
    [self setupWindow];
    [self setupRemoteCommands];
    [self startBundledServer];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return NO;
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
    if (!flag) {
        [self.window makeKeyAndOrderFront:nil];
    }
    [NSApp activateIgnoringOtherApps:YES];
    return YES;
}

- (void)applicationWillTerminate:(NSNotification *)notification {
    self.isQuitting = YES;
    [self stopBundledServer];
}

- (BOOL)windowShouldClose:(NSWindow *)sender {
    if (!self.isQuitting) {
        [sender orderOut:nil];
        return NO;
    }
    return YES;
}

- (void)windowDidEnterFullScreen:(NSNotification *)notification {
    [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.setFullscreenState(true)"];
}

- (void)windowDidExitFullScreen:(NSNotification *)notification {
    [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.setFullscreenState(false)"];
}

- (void)setupWindow {
    NSRect frame = NSMakeRect(0, 0, 1280, 760);
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable | NSWindowStyleMaskFullSizeContentView;
    self.window = [[NSWindow alloc] initWithContentRect:frame styleMask:style backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"172Mix 车机音乐台";
    self.window.titleVisibility = NSWindowTitleHidden;
    self.window.titlebarAppearsTransparent = YES;
    self.window.backgroundColor = [NSColor colorWithCalibratedRed:0.027 green:0.047 blue:0.094 alpha:1.0];
    self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window.minSize = NSMakeSize(400, 420);
    self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
    self.window.delegate = self;
    [self.window center];
    [self.window setFrameAutosaveName:@"Mix172CarDeckWindowV26"];

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    @try {
        [config.preferences setValue:@YES forKey:@"developerExtrasEnabled"];
    } @catch (NSException *ignored) {}
    WKUserContentController *ucc = [[WKUserContentController alloc] init];
    [ucc addScriptMessageHandler:self name:@"macCar"];
    config.userContentController = ucc;

    self.webView = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:config];
    self.webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    @try {
        [self.webView setValue:@NO forKey:@"drawsBackground"];
    } @catch (NSException *ignored) {}
    self.webView.customUserAgent = @"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15 172MixMac/2.6.0";

    NSString *loadingHtml =
        @"<!DOCTYPE html><html><body style='margin:0;height:100vh;background:#070C18;color:#F5F9FF;"
         "display:flex;flex-direction:column;align-items:center;justify-content:center;"
         "font-family:-apple-system,BlinkMacSystemFont,PingFang SC,sans-serif;gap:14px;'>"
         "<div style='width:58px;height:58px;border-radius:50%;border:4px solid rgba(0,229,255,0.2);"
         "border-top-color:#00E5FF;animation:s 0.9s linear infinite;'></div>"
         "<div style='font-size:20px;font-weight:800;letter-spacing:0.06em;'>172MIX 车机音乐台</div>"
         "<div style='font-size:13px;color:#8FA7C9;'>正在启动 Intel Mac 本地高清音频引擎...</div>"
         "<style>@keyframes s{to{transform:rotate(360deg)}}</style></body></html>";
    [self.webView loadHTMLString:loadingHtml baseURL:nil];

    [self.window.contentView addSubview:self.webView];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
}

- (void)startBundledServer {
    NSURL *resURL = [[NSBundle mainBundle] resourceURL];
    if (!resURL) return;
    NSURL *nodeBin = [resURL URLByAppendingPathComponent:@"bin/node"];
    NSURL *appDir = [resURL URLByAppendingPathComponent:@"app"];
    NSURL *serverScript = [appDir URLByAppendingPathComponent:@"server.mjs"];

    NSFileManager *fm = [NSFileManager defaultManager];
    if (![fm isExecutableFileAtPath:nodeBin.path] || ![fm fileExistsAtPath:serverScript.path]) {
        [self showStartupError:@"应用资源不完整：未找到内置音频服务。"];
        return;
    }

    NSTask *task = [[NSTask alloc] init];
    task.executableURL = nodeBin;
    task.arguments = @[serverScript.path];
    task.currentDirectoryURL = appDir;

    NSMutableDictionary *env = [[[NSProcessInfo processInfo] environment] mutableCopy];
    env[@"HOST"] = @"127.0.0.1";
    env[@"PORT"] = [NSString stringWithFormat:@"%u", self.serverPort];
    env[@"CACHE_DIR"] = self.cacheDirPath;
    task.environment = env;
    task.standardOutput = [NSPipe pipe];
    task.standardError = [NSPipe pipe];

    __weak typeof(self) weakSelf = self;
    task.terminationHandler = ^(NSTask *t) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf || strongSelf.isQuitting) return;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
            if (!strongSelf.isQuitting) {
                [strongSelf startBundledServer];
            }
        });
    };

    NSError *err = nil;
    if ([task launchAndReturnError:&err]) {
        self.serverTask = task;
        [self waitForServerAttempt:0];
    } else {
        [self showStartupError:[NSString stringWithFormat:@"启动本地服务失败：%@", err.localizedDescription ?: @"未知错误"]];
    }
}

- (void)stopBundledServer {
    NSTask *task = self.serverTask;
    self.serverTask = nil;
    if (task && task.isRunning) {
        pid_t pid = task.processIdentifier;
        [task terminate];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.6 * NSEC_PER_SEC)), dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
            if (task.isRunning && pid > 0) {
                kill(pid, SIGKILL);
            }
        });
    }
}

- (void)waitForServerAttempt:(NSInteger)attempt {
    if (self.isQuitting) return;
    NSString *urlStr = [NSString stringWithFormat:@"http://127.0.0.1:%u/api/genres", self.serverPort];
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:urlStr]];
    req.timeoutInterval = 1.0;

    __weak typeof(self) weakSelf = self;
    [[[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *resp, NSError *err) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf || strongSelf.isQuitting) return;
        NSHTTPURLResponse *http = (NSHTTPURLResponse *)resp;
        if (http && http.statusCode == 200) {
            dispatch_async(dispatch_get_main_queue(), ^{
                NSURL *mainURL = [NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%u/", strongSelf.serverPort]];
                [strongSelf.webView loadRequest:[NSURLRequest requestWithURL:mainURL]];
            });
            return;
        }
        if (attempt < 45) {
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
                [strongSelf waitForServerAttempt:attempt + 1];
            });
        } else {
            dispatch_async(dispatch_get_main_queue(), ^{
                [strongSelf showStartupError:[NSString stringWithFormat:@"本地音频引擎启动超时（端口 %u），请重启应用。", strongSelf.serverPort]];
            });
        }
    }] resume];
}

- (void)showStartupError:(NSString *)msg {
    NSString *safe = [msg stringByReplacingOccurrencesOfString:@"<" withString:@"&lt;"];
    NSString *html = [NSString stringWithFormat:
        @"<!DOCTYPE html><html><body style='margin:0;height:100vh;background:#070C18;color:#fff;"
         "display:flex;flex-direction:column;align-items:center;justify-content:center;"
         "font-family:-apple-system,sans-serif;padding:40px;text-align:center;'>"
         "<h2 style='color:#FF4D8D;'>172Mix 启动异常</h2>"
         "<p style='color:#C5D6EE;max-width:480px;line-height:1.6;'>%@</p></body></html>", safe];
    [self.webView loadHTMLString:html baseURL:nil];
}

- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.name isEqualToString:@"macCar"]) return;
    if (![message.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *body = (NSDictionary *)message.body;
    NSString *type = [body[@"type"] isKindOfClass:[NSString class]] ? body[@"type"] : @"";
    if ([type isEqualToString:@"nowPlaying"]) {
        [self updateNowPlayingInfo:body];
    } else if ([type isEqualToString:@"pickWallpaper"]) {
        [self pickWallpaperFromMac];
    }
}

- (void)updateNowPlayingInfo:(NSDictionary *)info {
    NSMutableDictionary *np = [NSMutableDictionary dictionary];
    np[MPMediaItemPropertyTitle] = [info[@"title"] isKindOfClass:[NSString class]] ? info[@"title"] : @"172Mix 车机音乐台";
    np[MPMediaItemPropertyArtist] = [info[@"artist"] isKindOfClass:[NSString class]] ? info[@"artist"] : @"172Mix DJ";
    np[MPMediaItemPropertyAlbumTitle] = @"172Mix 车机音乐台";
    NSNumber *dur = [info[@"duration"] isKindOfClass:[NSNumber class]] ? info[@"duration"] : nil;
    if (dur && dur.doubleValue > 0) np[MPMediaItemPropertyPlaybackDuration] = dur;
    NSNumber *pos = [info[@"position"] isKindOfClass:[NSNumber class]] ? info[@"position"] : nil;
    if (pos && pos.doubleValue >= 0) np[MPNowPlayingInfoPropertyElapsedPlaybackTime] = pos;
    BOOL playing = [info[@"playing"] boolValue];
    np[MPNowPlayingInfoPropertyPlaybackRate] = playing ? @1.0 : @0.0;
    MPNowPlayingInfoCenter *center = [MPNowPlayingInfoCenter defaultCenter];
    center.nowPlayingInfo = np;
    center.playbackState = playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
}

- (void)pickWallpaperFromMac {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.title = @"选择 172Mix 背景壁纸";
    panel.canChooseFiles = YES;
    panel.canChooseDirectories = NO;
    panel.allowsMultipleSelection = NO;
    if (@available(macOS 11.0, *)) {
        panel.allowedContentTypes = @[UTTypeImage];
    }
    __weak typeof(self) weakSelf = self;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf || result != NSModalResponseOK || !panel.URL) return;
        NSURL *picked = panel.URL;
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            NSImage *img = [[NSImage alloc] initWithContentsOfURL:picked];
            if (!img) return;
            NSData *tiff = [img TIFFRepresentation];
            NSBitmapImageRep *rep = [NSBitmapImageRep imageRepWithData:tiff];
            if (!rep) return;

            CGFloat maxDim = 1920.0;
            CGFloat w = (CGFloat)rep.pixelsWide;
            CGFloat h = (CGFloat)rep.pixelsHigh;
            CGFloat scale = MIN(1.0, maxDim / MAX(1.0, MAX(w, h)));
            NSInteger outW = MAX(1, (NSInteger)llround(w * scale));
            NSInteger outH = MAX(1, (NSInteger)llround(h * scale));

            NSBitmapImageRep *targetRep = rep;
            if (scale < 1.0) {
                NSBitmapImageRep *scaled = [[NSBitmapImageRep alloc]
                    initWithBitmapDataPlanes:NULL pixelsWide:outW pixelsHigh:outH
                    bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO
                    colorSpaceName:NSCalibratedRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
                if (scaled) {
                    [NSGraphicsContext saveGraphicsState];
                    NSGraphicsContext *gc = [NSGraphicsContext graphicsContextWithBitmapImageRep:scaled];
                    gc.imageInterpolation = NSImageInterpolationHigh;
                    [NSGraphicsContext setCurrentContext:gc];
                    [img drawInRect:NSMakeRect(0, 0, outW, outH) fromRect:NSZeroRect operation:NSCompositingOperationCopy fraction:1.0];
                    [NSGraphicsContext restoreGraphicsState];
                    targetRep = scaled;
                }
            }

            NSData *jpeg = [targetRep representationUsingType:NSBitmapImageFileTypeJPEG properties:@{NSImageCompressionFactor: @0.88}];
            if (!jpeg) return;
            NSString *outPath = [strongSelf.cacheDirPath stringByAppendingPathComponent:@"custom_bg.jpg"];
            [jpeg writeToFile:outPath atomically:YES];
            long long ts = (long long)([[NSDate date] timeIntervalSince1970] * 1000.0);
            NSString *js = [NSString stringWithFormat:@"window.onAndroidWallpaperSaved && window.onAndroidWallpaperSaved(\"/api/wallpaper/custom?t=%lld\")", ts];
            [strongSelf evalJS:js];
        });
    }];
}

- (void)setupRemoteCommands {
    MPRemoteCommandCenter *cc = [MPRemoteCommandCenter sharedCommandCenter];
    __weak typeof(self) weakSelf = self;

    cc.playCommand.enabled = YES;
    [cc.playCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.play()"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.pauseCommand.enabled = YES;
    [cc.pauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.pause()"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.togglePlayPauseCommand.enabled = YES;
    [cc.togglePlayPauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.togglePlay()"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.nextTrackCommand.enabled = YES;
    [cc.nextTrackCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.next()"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.previousTrackCommand.enabled = YES;
    [cc.previousTrackCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.prev()"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.skipForwardCommand.enabled = YES;
    cc.skipForwardCommand.preferredIntervals = @[@15];
    [cc.skipForwardCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.seekDelta(15)"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.skipBackwardCommand.enabled = YES;
    cc.skipBackwardCommand.preferredIntervals = @[@15];
    [cc.skipBackwardCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        [weakSelf evalJS:@"window.__172MixMacControl && window.__172MixMacControl.seekDelta(-15)"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];

    cc.changePlaybackPositionCommand.enabled = YES;
    [cc.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) {
        if ([e isKindOfClass:[MPChangePlaybackPositionCommandEvent class]]) {
            MPChangePlaybackPositionCommandEvent *pe = (MPChangePlaybackPositionCommandEvent *)e;
            [weakSelf evalJS:[NSString stringWithFormat:@"window.__172MixMacControl && window.__172MixMacControl.seekTo(%.2f)", pe.positionTime]];
            return MPRemoteCommandHandlerStatusSuccess;
        }
        return MPRemoteCommandHandlerStatusCommandFailed;
    }];
}

- (void)setupMenuBar {
    NSMenu *mainMenu = [[NSMenu alloc] init];

    NSMenuItem *appItem = [[NSMenuItem alloc] init];
    NSMenu *appMenu = [[NSMenu alloc] init];
    [appMenu addItemWithTitle:@"关于 172Mix 车机音乐台" action:@selector(showAbout) keyEquivalent:@""];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"音效 EQ 与亮度设置..." action:@selector(menuOpenSettings) keyEquivalent:@","];
    [appMenu addItemWithTitle:@"主题与壁纸..." action:@selector(menuOpenTheme) keyEquivalent:@"t"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"隐藏 172Mix" action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItemWithTitle:@"退出 172Mix 车机音乐台" action:@selector(terminate:) keyEquivalent:@"q"];
    appItem.submenu = appMenu;
    [mainMenu addItem:appItem];

    NSMenuItem *editItem = [[NSMenuItem alloc] init];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"编辑"];
    [editMenu addItemWithTitle:@"撤销" action:NSSelectorFromString(@"undo:") keyEquivalent:@"z"];
    [editMenu addItemWithTitle:@"重做" action:NSSelectorFromString(@"redo:") keyEquivalent:@"Z"];
    [editMenu addItem:[NSMenuItem separatorItem]];
    [editMenu addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [editMenu addItemWithTitle:@"拷贝" action:@selector(copy:) keyEquivalent:@"c"];
    [editMenu addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [editMenu addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
    editItem.submenu = editMenu;
    [mainMenu addItem:editItem];

    NSMenuItem *playItem = [[NSMenuItem alloc] init];
    NSMenu *playMenu = [[NSMenu alloc] initWithTitle:@"播放控制"];
    [playMenu addItemWithTitle:@"播放 / 暂停" action:@selector(menuTogglePlay) keyEquivalent:@"p"];
    [playMenu addItemWithTitle:@"上一首" action:@selector(menuPrev) keyEquivalent:@"["];
    [playMenu addItemWithTitle:@"下一首" action:@selector(menuNext) keyEquivalent:@"]"];
    [playMenu addItem:[NSMenuItem separatorItem]];
    [playMenu addItemWithTitle:@"快退 15 秒" action:@selector(menuRew) keyEquivalent:@""];
    [playMenu addItemWithTitle:@"快进 15 秒" action:@selector(menuFwd) keyEquivalent:@""];
    [playMenu addItem:[NSMenuItem separatorItem]];
    [playMenu addItemWithTitle:@"切换沉浸抽屉模式" action:@selector(menuToggleImmersive) keyEquivalent:@"i"];
    [playMenu addItemWithTitle:@"立即护眼降亮" action:@selector(menuDimNow) keyEquivalent:@"d"];
    playItem.submenu = playMenu;
    [mainMenu addItem:playItem];

    NSMenuItem *viewItem = [[NSMenuItem alloc] init];
    NSMenu *viewMenu = [[NSMenu alloc] initWithTitle:@"窗口视图"];
    [viewMenu addItemWithTitle:@"桌面标准 (1280×760)" action:@selector(presetDesktop) keyEquivalent:@"1"];
    [viewMenu addItemWithTitle:@"车机超宽屏 (1440×540)" action:@selector(presetCarWide) keyEquivalent:@"2"];
    [viewMenu addItemWithTitle:@"大车机横屏 (1680×630)" action:@selector(presetCarLarge) keyEquivalent:@"3"];
    [viewMenu addItemWithTitle:@"竖屏车机 (430×840)" action:@selector(presetPortrait) keyEquivalent:@"4"];
    [viewMenu addItem:[NSMenuItem separatorItem]];
    NSMenuItem *fsItem = [[NSMenuItem alloc] initWithTitle:@"切换全屏模式" action:@selector(toggleFullScreen:) keyEquivalent:@"f"];
    fsItem.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
    [viewMenu addItem:fsItem];
    [viewMenu addItem:[NSMenuItem separatorItem]];
    [viewMenu addItemWithTitle:@"在 Finder 中打开离线缓存目录" action:@selector(openCacheFolder) keyEquivalent:@""];
    [viewMenu addItemWithTitle:@"重新加载界面" action:@selector(reloadWebView) keyEquivalent:@"r"];
    viewItem.submenu = viewMenu;
    [mainMenu addItem:viewItem];

    NSApp.mainMenu = mainMenu;
}

- (void)showAbout {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"172Mix 车机音乐台 v2.6.0 (Intel Mac x86_64)";
    alert.informativeText = @"原生 Intel Mac 桌面版 · 内置高清音频代理与离线缓存引擎。\n支持 Mac 媒体键 / 控制中心 / 沉浸下收抽屉 / 护眼自动降亮 / 5 段车载 EQ。";
    [alert runModal];
}

- (void)menuOpenSettings { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.openSettings()"]; }
- (void)menuOpenTheme { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.openTheme()"]; }
- (void)menuTogglePlay { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.togglePlay()"]; }
- (void)menuPrev { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.prev()"]; }
- (void)menuNext { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.next()"]; }
- (void)menuRew { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.seekDelta(-15)"]; }
- (void)menuFwd { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.seekDelta(15)"]; }
- (void)menuToggleImmersive { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.toggleImmersive()"]; }
- (void)menuDimNow { [self evalJS:@"window.__172MixMacControl && window.__172MixMacControl.dimNow()"]; }
- (void)presetDesktop { [self resizeWindowW:1280 H:760]; }
- (void)presetCarWide { [self resizeWindowW:1440 H:540]; }
- (void)presetCarLarge { [self resizeWindowW:1680 H:630]; }
- (void)presetPortrait { [self resizeWindowW:430 H:840]; }
- (void)openCacheFolder { [[NSWorkspace sharedWorkspace] openURL:[NSURL fileURLWithPath:self.cacheDirPath]]; }
- (void)reloadWebView { [self.webView reload]; }

- (void)resizeWindowW:(CGFloat)w H:(CGFloat)h {
    if (!self.window) return;
    if ((self.window.styleMask & NSWindowStyleMaskFullScreen) != 0) {
        [self.window toggleFullScreen:nil];
    }
    NSRect f = self.window.frame;
    CGFloat cx = NSMidX(f);
    CGFloat cy = NSMidY(f);
    f.size = NSMakeSize(w, h);
    f.origin = NSMakePoint(cx - w / 2.0, cy - h / 2.0);
    [self.window setFrame:f display:YES animate:YES];
}

- (void)evalJS:(NSString *)script {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.webView evaluateJavaScript:script completionHandler:nil];
    });
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    if (url && ([url.scheme isEqualToString:@"about"] || [url.host isEqualToString:@"127.0.0.1"] || [url.host isEqualToString:@"localhost"])) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    decisionHandler(WKNavigationActionPolicyCancel);
}

@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        Mix172AppDelegate *delegate = [[Mix172AppDelegate alloc] init];
        app.delegate = delegate;
        [app run];
    }
    return 0;
}
