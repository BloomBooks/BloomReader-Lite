// swift-tools-version:5.9
// Runs the unit tests of Rules on any computer with Swift: `swift test --package-path` with this folder. The app does
// not use this package; it takes the same files through ExpoAppOrigin.podspec.
import PackageDescription

let package = Package(
  name: "AppOriginRules",
  targets: [
    .target(name: "AppOriginRules", path: "Rules"),
    .testTarget(name: "AppOriginRulesTests", dependencies: ["AppOriginRules"], path: "Tests"),
  ]
)
