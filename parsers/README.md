# Aether parsers

This library provides a collection of manga parsers for convenient access manga available on the web. It can be used in
JVM and Android applications.

Originally derived from the kotatsu-parsers library (GPL-3.0); see LICENSE.

## Usage

Include the module in your build, e.g. as a composite build or a Gradle project dependency:

```kotlin
dependencies {
    implementation(project(":aether-parsers"))
}
```

Each parser is a single class that extends a base parser in `app.aether.parsers.core`.
Source code lives under `src/main/kotlin/app/aether/parsers/site/`.

## Build

Requires JDK 8 toolchain (configured in build.gradle.kts). Run:

```sh
./gradlew compileKotlin
```

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).
