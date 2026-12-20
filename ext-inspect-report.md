# Extension serializer inspection (v2)

dex files: ['classes.dex']

### classes.dex
- `childSerializers`: 10 method_id(s), 10 class(es)
    - `Lg2;`
    - `Li2;`
    - `Lj1;`
    - `Lk;`
    - `Lm1;`
    - `Lm2;`
- `typeParametersSerializers`: 1 method_id(s), 1 class(es)
    - `Lm2;`
- `serialize`: 10 method_id(s), 10 class(es)
    - `Lg2;`
    - `Li2;`
    - `Lj1;`
    - `Lk;`
    - `Lm1;`
    - `Lm2;`
- `deserialize`: 10 method_id(s), 10 class(es)
    - `Lg2;`
    - `Li2;`
    - `Lj1;`
    - `Lk;`
    - `Lm1;`
    - `Lm2;`
- classes implementing GeneratedSerializer: **0**


## dependencyInsight @ 99611d7 (per-dep excludes only)
```
--- debugRuntimeClasspath ---
................................................................................................................................
Unzipping /home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl/gradle-9.0.0-bin.zip to /home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl
Set executable permissions for: /home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl/gradle-9.0.0/bin/gradle
Welcome to Gradle 9.0.0!
Here are the highlights of this release:
 - Configuration Cache is the recommended execution mode
 - Gradle requires JVM 17 or higher to run
 - Build scripts use Kotlin 2.2 and Groovy 4.0
 - Improved Kotlin DSL script compilation avoidance
For more details see https://docs.gradle.org/9.0.0/release-notes.html
Starting a Gradle Daemon (subsequent builds will be faster)
> Task :parsers:buildSrc:checkKotlinGradlePluginConfigurationErrors SKIPPED
> Task :app:dependencyInsight
> Task :parsers:buildSrc:compileKotlin
> Task :parsers:buildSrc:compileJava NO-SOURCE
> Task :parsers:buildSrc:compileGroovy NO-SOURCE
> Task :parsers:buildSrc:pluginDescriptors
> Task :parsers:buildSrc:processResources
> Task :parsers:buildSrc:classes
> Task :parsers:buildSrc:jar
:jar: No valid plugin descriptors were found in META-INF/gradle-plugins
> Task :app:dependencyInsight
No dependencies matching given input were found in configuration ':app:debugRuntimeClasspath'
[Incubating] Problems report is available at: file:///tmp/oldsrc/build/reports/problems/problems-report.html
Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.
You can use '--warning-mode all' to show the individual deprecation warnings and determine if they come from your own scripts or plugins.
For more on this, please refer to https://docs.gradle.org/9.0.0/userguide/command_line_interface.html#sec:command_line_warnings in the Gradle documentation.
BUILD SUCCESSFUL in 2m 12s
5 actionable tasks: 5 executed
Consider enabling configuration cache to speed up this build: https://docs.gradle.org/9.0.0/userguide/configuration_cache_enabling.html
--- debugCompileClasspath ---
> Task :parsers:buildSrc:checkKotlinGradlePluginConfigurationErrors SKIPPED
> Task :parsers:buildSrc:compileKotlin UP-TO-DATE
> Task :parsers:buildSrc:compileJava NO-SOURCE
> Task :parsers:buildSrc:compileGroovy NO-SOURCE
> Task :parsers:buildSrc:pluginDescriptors UP-TO-DATE
> Task :parsers:buildSrc:processResources UP-TO-DATE
> Task :parsers:buildSrc:classes UP-TO-DATE
> Task :parsers:buildSrc:jar UP-TO-DATE
> Task :app:dependencyInsight
No dependencies matching given input were found in configuration ':app:debugCompileClasspath'
[Incubating] Problems report is available at: file:///tmp/oldsrc/build/reports/problems/problems-report.html
Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.
You can use '--warning-mode all' to show the individual deprecation warnings and determine if they come from your own scripts or plugins.
For more on this, please refer to https://docs.gradle.org/9.0.0/userguide/command_line_interface.html#sec:command_line_warnings in the Gradle documentation.
BUILD SUCCESSFUL in 2s
5 actionable tasks: 1 executed, 4 up-to-date
Consider enabling configuration cache to speed up this build: https://docs.gradle.org/9.0.0/userguide/configuration_cache_enabling.html
--- runtime tree (serialization lines) ---
|    |    |    |         |         +--- androidx.lifecycle:lifecycle-common:2.9.2 -> 2.9.4 (*)
|    |    |    |         |         +--- org.jetbrains.kotlin:kotlin-stdlib -> 2.4.10 (*)
|    |    |    |         |         +--- org.jetbrains.kotlinx:kotlinx-coroutines-core:1.8.1 -> 1.11.0 (*)
|    |    |    |         |         +--- org.jetbrains.kotlinx:kotlinx-serialization-core:1.7.3 -> 1.11.0
|    |    |    |         |         |    \--- org.jetbrains.kotlinx:kotlinx-serialization-core-jvm:1.11.0
|    |    |    |         |         |         +--- org.jetbrains.kotlinx:kotlinx-serialization-bom:1.11.0
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-core:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-jvm:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-io-jvm:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-io:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-okio-jvm:1.11.0 (c)
|    |    |    |         |         |         |    +--- org.jetbrains.kotlinx:kotlinx-serialization-protobuf-jvm:1.11.0 (c)
|    |    |    |         |         |         |    \--- org.jetbrains.kotlinx:kotlinx-serialization-core-jvm:1.11.0 (c)
|    |    |    |         |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.3.20 -> 2.4.10 (*)
--
|    |    |    |         +--- org.jetbrains.kotlin:kotlin-stdlib -> 2.4.10 (*)
|    |    |    |         +--- org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1 -> 1.11.0 (*)
|    |    |    |         +--- org.jetbrains.kotlinx:kotlinx-coroutines-core:1.8.1 -> 1.11.0 (*)
|    |    |    |         +--- org.jetbrains.kotlinx:kotlinx-serialization-core:1.7.3 -> 1.11.0 (*)
|    |    |    |         +--- androidx.lifecycle:lifecycle-common:2.9.4 (c)
--
|    |              \--- com.squareup.zstd:zstd-kmp-android:0.4.0
|    |                   \--- org.jetbrains.kotlin:kotlin-stdlib:2.2.20 -> 2.4.10 (*)
|    +--- org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0 (*)
|    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-jvm:1.11.0
|    |    +--- org.jetbrains.kotlinx:kotlinx-serialization-bom:1.11.0 (*)
|    |    \--- org.jetbrains.kotlin:kotlin-stdlib:2.3.20 -> 2.4.10 (*)
|    +--- org.jetbrains.kotlinx:kotlinx-serialization-json-okio-jvm:1.11.0
|    |    +--- org.jetbrains.kotlinx:kotlinx-serialization-bom:1.11.0 (*)
|    |    +--- org.jetbrains.kotlin:kotlin-stdlib:2.3.20 -> 2.4.10 (*)
|    |    +--- org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0
|    |    |    \--- org.jetbrains.kotlinx:kotlinx-serialization-json-jvm:1.11.0 (*)
|    |    \--- com.squareup.okio:okio:3.9.0 -> 3.17.0 (*)
|    +--- org.jetbrains.kotlinx:kotlinx-serialization-protobuf-jvm:1.11.0
|    |    +--- org.jetbrains.kotlinx:kotlinx-serialization-bom:1.11.0 (*)
|    |    \--- org.jetbrains.kotlin:kotlin-stdlib:2.3.20 -> 2.4.10 (*)
--
|    +--- org.jetbrains.kotlin:kotlin-stdlib:2.1.21 -> 2.4.10 (*)
|    \--- com.squareup.okhttp3:okhttp:5.4.0 (*)
+--- com.squareup.okio:okio:3.16.1 -> 3.17.0 (*)
+--- org.jetbrains.kotlinx:kotlinx-serialization-json-jvm:1.11.0 (*)
+--- com.hannesdorfmann:adapterdelegates4-kotlin-dsl:4.3.2
--
|    |         |         |         |         |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.0 -> 2.4.10 (*)
|    |         |         |         |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.0 -> 2.4.10 (*)
|    |         |         |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.20 -> 2.4.10 (*)
|    |         |         |         +--- org.jetbrains.kotlinx:kotlinx-serialization-core:1.8.1 -> 1.11.0 (*)
|    |         |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.20 -> 2.4.10 (*)
|    |         |         +--- org.jetbrains.kotlinx:kotlinx-serialization-core:1.8.1 -> 1.11.0 (*)
|    |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.20 -> 2.4.10 (*)
--
|    |         |         +--- org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2 -> 1.11.0 (*)
|    |         |         +--- io.ktor:ktor-utils:3.1.3 (*)
|    |         |         \--- org.jetbrains.kotlin:kotlin-stdlib:2.1.20 -> 2.4.10 (*)
|    |         +--- io.ktor:ktor-websocket-serialization:3.1.3
|    |         |    \--- io.ktor:ktor-websocket-serialization-jvm:3.1.3
|    |         |         +--- org.slf4j:slf4j-api:2.0.16
|    |         |         +--- org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2 -> 1.11.0 (*)
|    |         |         +--- io.ktor:ktor-serialization:3.1.3
```
