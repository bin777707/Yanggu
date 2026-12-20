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
WARNING: A restricted method in java.lang.System has been called
WARNING: java.lang.System::load has been called by net.rubygrapefruit.platform.internal.NativeLibraryLoader in an unnamed module (file:/home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl/gradle-9.0.0/lib/native-platform-0.22-milestone-28.jar)
WARNING: Use --enable-native-access=ALL-UNNAMED to avoid a warning for callers in this module
WARNING: Restricted methods will be blocked in a future release unless native access is enabled
Welcome to Gradle 9.0.0!
Here are the highlights of this release:
 - Configuration Cache is the recommended execution mode
 - Gradle requires JVM 17 or higher to run
 - Build scripts use Kotlin 2.2 and Groovy 4.0
 - Improved Kotlin DSL script compilation avoidance
For more details see https://docs.gradle.org/9.0.0/release-notes.html
Starting a Gradle Daemon (subsequent builds will be faster)
> Task :app:dependencyInsight FAILED
[Incubating] Problems report is available at: file:///tmp/oldsrc/build/reports/problems/problems-report.html
FAILURE: Build failed with an exception.
* What went wrong:
Could not resolve all dependencies for configuration ':parsers:buildSrc:buildScriptClasspath'.
> Could not resolve project :parsers:buildSrc.
  Required by:
      project ':parsers:buildSrc'
   > Failed to calculate the value of task ':parsers:buildSrc:compileJava' property 'javaCompiler'.
      > Cannot find a Java installation on your machine (Linux 7.0.0-1024-azure amd64) matching: {languageVersion=8, vendor=any vendor, implementation=vendor-specific, nativeImageCapable=false}. Toolchain download repositories have not been configured.
* Try:
> Learn more about toolchain auto-detection and auto-provisioning at https://docs.gradle.org/9.0.0/userguide/toolchains.html#sec:auto_detection.
> Learn more about toolchain repositories at https://docs.gradle.org/9.0.0/userguide/toolchains.html#sub:download_repositories.
> Run with --stacktrace option to get the stack trace.
> Run with --info or --debug option to get more log output.
> Run with --scan to generate a Build Scan (Powered by Develocity).
> Get more help at https://help.gradle.org.
Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.
You can use '--warning-mode all' to show the individual deprecation warnings and determine if they come from your own scripts or plugins.
For more on this, please refer to https://docs.gradle.org/9.0.0/userguide/command_line_interface.html#sec:command_line_warnings in the Gradle documentation.
BUILD FAILED in 1m 31s
1 actionable task: 1 executed
--- debugCompileClasspath ---
WARNING: A restricted method in java.lang.System has been called
WARNING: java.lang.System::load has been called by net.rubygrapefruit.platform.internal.NativeLibraryLoader in an unnamed module (file:/home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl/gradle-9.0.0/lib/native-platform-0.22-milestone-28.jar)
WARNING: Use --enable-native-access=ALL-UNNAMED to avoid a warning for callers in this module
WARNING: Restricted methods will be blocked in a future release unless native access is enabled
> Task :app:dependencyInsight FAILED
[Incubating] Problems report is available at: file:///tmp/oldsrc/build/reports/problems/problems-report.html
FAILURE: Build failed with an exception.
* What went wrong:
Could not resolve all dependencies for configuration ':parsers:buildSrc:buildScriptClasspath'.
> Could not resolve project :parsers:buildSrc.
  Required by:
      project ':parsers:buildSrc'
   > Failed to calculate the value of task ':parsers:buildSrc:compileJava' property 'javaCompiler'.
      > Cannot find a Java installation on your machine (Linux 7.0.0-1024-azure amd64) matching: {languageVersion=8, vendor=any vendor, implementation=vendor-specific, nativeImageCapable=false}. Toolchain download repositories have not been configured.
* Try:
> Learn more about toolchain auto-detection and auto-provisioning at https://docs.gradle.org/9.0.0/userguide/toolchains.html#sec:auto_detection.
> Learn more about toolchain repositories at https://docs.gradle.org/9.0.0/userguide/toolchains.html#sub:download_repositories.
> Run with --stacktrace option to get the stack trace.
> Run with --info or --debug option to get more log output.
> Run with --scan to generate a Build Scan (Powered by Develocity).
> Get more help at https://help.gradle.org.
Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.
You can use '--warning-mode all' to show the individual deprecation warnings and determine if they come from your own scripts or plugins.
For more on this, please refer to https://docs.gradle.org/9.0.0/userguide/command_line_interface.html#sec:command_line_warnings in the Gradle documentation.
BUILD FAILED in 1s
1 actionable task: 1 executed
--- ksp ---
WARNING: A restricted method in java.lang.System has been called
WARNING: java.lang.System::load has been called by net.rubygrapefruit.platform.internal.NativeLibraryLoader in an unnamed module (file:/home/runner/.gradle/wrapper/dists/gradle-9.0.0-bin/d6wjpkvcgsg3oed0qlfss3wgl/gradle-9.0.0/lib/native-platform-0.22-milestone-28.jar)
WARNING: Use --enable-native-access=ALL-UNNAMED to avoid a warning for callers in this module
WARNING: Restricted methods will be blocked in a future release unless native access is enabled
[Incubating] Problems report is available at: file:///tmp/oldsrc/build/reports/problems/problems-report.html
FAILURE: Build failed with an exception.
* What went wrong:
Could not determine the dependencies of task ':app:dependencyInsight'.
> Resolving dependency configuration 'ksp' is not allowed as it is defined as 'canBeResolved=false'.
  Instead, a resolvable ('canBeResolved=true') dependency configuration that extends 'ksp' should be resolved.
* Try:
> Run with --stacktrace option to get the stack trace.
> Run with --info or --debug option to get more log output.
> Run with --scan to generate a Build Scan (Powered by Develocity).
> Get more help at https://help.gradle.org.
Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.
You can use '--warning-mode all' to show the individual deprecation warnings and determine if they come from your own scripts or plugins.
For more on this, please refer to https://docs.gradle.org/9.0.0/userguide/command_line_interface.html#sec:command_line_warnings in the Gradle documentation.
BUILD FAILED in 970ms
```
