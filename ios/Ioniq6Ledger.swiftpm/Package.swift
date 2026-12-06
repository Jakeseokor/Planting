// swift-tools-version: 5.8

// 아이오닉6 차계부 아이폰 앱(Swift Playgrounds / Xcode 앱 패키지).
// Web/index.html(= public/ioniq6/index.html 복사본)을 앱 안에서 그대로 보여준다.
// Swift Playgrounds에서 앱 설정을 바꾸면 이 파일이 다시 만들어질 수 있다.

import PackageDescription
import AppleProductTypes

let package = Package(
    name: "차계부",
    platforms: [
        .iOS("16.0")
    ],
    products: [
        .iOSApplication(
            name: "차계부",
            targets: ["AppModule"],
            bundleIdentifier: "kr.planting.ioniq6ledger",
            displayVersion: "1.0",
            bundleVersion: "1",
            appIcon: .asset("AppIcon"),
            accentColor: .presetColor(.blue),
            supportedDeviceFamilies: [
                .phone,
                .pad
            ],
            supportedInterfaceOrientations: [
                .portrait,
                .landscapeRight,
                .landscapeLeft,
                .portraitUpsideDown(.when(deviceFamilies: [.pad]))
            ]
        )
    ],
    targets: [
        .executableTarget(
            name: "AppModule",
            path: ".",
            resources: [.copy("Web")]
        )
    ]
)
