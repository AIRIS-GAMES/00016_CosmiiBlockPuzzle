import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    // アプリが裏に回ったら BGM を止め、戻ったらまた流す（Web 側の audio.ts が受け取る）
    func sceneDidEnterBackground(_ scene: UIScene) {
        callAudio("sleep")
    }

    func sceneWillResignActive(_ scene: UIScene) {
        callAudio("sleep")
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        callAudio("wake")
    }

    private func callAudio(_ name: String) {
        guard let bridge = window?.rootViewController as? CAPBridgeViewController else { return }
        bridge.webView?.evaluateJavaScript("window.cosmiiAudio && window.cosmiiAudio.\(name)()", completionHandler: nil)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
