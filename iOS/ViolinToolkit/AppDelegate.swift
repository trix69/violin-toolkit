import UIKit
import AVFoundation

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        /* sound plays even with the silent switch on (a metronome or tuning note should be heard) */
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        return true
    }
}

/// One window (Info.plist UIApplicationSceneManifest, no multiple windows). Scenes are what iPadOS windowing uses and
/// what builds with the next SDK (Xcode 27) require. Links arrive here: universal links
/// (https://trix69.github.io/violin-toolkit/#tuner, a piece's QR #t=cs) and the website's Smart App Banner "Open".
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var page: WebViewController? { window?.rootViewController as? WebViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: ws)
        let vc = WebViewController()
        /* opened by a link: the page starts with its #part */
        if let u = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb })?.webpageURL { vc.openLink(u) }
        else if let u = connectionOptions.urlContexts.first?.url { vc.openLink(u) }
        w.rootViewController = vc
        w.makeKeyAndVisible()
        window = w
    }
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        guard userActivity.activityType == NSUserActivityTypeBrowsingWeb, let url = userActivity.webpageURL else { return }
        page?.openLink(url)
    }
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if let url = URLContexts.first?.url { page?.openLink(url) }
    }
}
