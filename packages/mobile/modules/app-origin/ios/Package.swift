// swift-tools-version:5.9
// Runs the unit tests of Rules and Zip on any computer with Swift: `swift test --package-path` with this folder. The app
// does not use this package; it takes the same files, and the same version of ZIPFoundation, through ExpoAppOrigin.podspec.
import PackageDescription

let package = Package(
  name: "AppOriginRules",
  dependencies: [.package(url: "https://github.com/weichsel/ZIPFoundation.git", exact: "0.9.21")],
  targets: [
    .target(name: "AppOriginRules", path: "Rules"),
    .target(name: "BookZip", dependencies: ["ZIPFoundation"], path: "Zip"),
    .testTarget(
      name: "AppOriginRulesTests", dependencies: ["AppOriginRules", "BookZip", "ZIPFoundation"], path: "Tests"),
  ]
)
