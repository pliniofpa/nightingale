fn copy_icons(source: &std::path::Path, destination: &std::path::Path) -> std::io::Result<()> {
    std::fs::create_dir_all(destination)?;
    for entry in std::fs::read_dir(source)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_icons(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        println!("cargo:rerun-if-changed=android/MainActivity.kt");
        println!("cargo:rerun-if-changed=android/RemoteNetworkPlugin.kt");
        println!("cargo:rerun-if-changed=android/FullscreenPlugin.kt");
        println!("cargo:rerun-if-changed=../src-tauri/icons/android");
        println!("cargo:rerun-if-changed=android/PreparedFoldersPlugin.kt");
        println!("cargo:rerun-if-changed=android/MicrophoneStatusPlugin.kt");
        if let Some(project) = std::env::var_os("TAURI_ANDROID_PROJECT_PATH") {
            let project = std::path::PathBuf::from(project);
            copy_icons(
                std::path::Path::new("../src-tauri/icons/android"),
                &project.join("app/src/main/res"),
            )?;
            let activity =
                project.join("app/src/main/java/com/rzru/nightingale/player/MainActivity.kt");
            std::fs::copy(
                "android/RemoteNetworkPlugin.kt",
                activity.with_file_name("RemoteNetworkPlugin.kt"),
            )?;
            let plugin = activity.with_file_name("PreparedFoldersPlugin.kt");
            std::fs::copy("android/MainActivity.kt", &activity)?;
            std::fs::copy(
                "android/FullscreenPlugin.kt",
                activity.with_file_name("FullscreenPlugin.kt"),
            )?;
            std::fs::copy("android/PreparedFoldersPlugin.kt", plugin)?;
            std::fs::copy(
                "android/MicrophoneStatusPlugin.kt",
                activity.with_file_name("MicrophoneStatusPlugin.kt"),
            )?;
        }
        tauri_plugin::mobile::update_android_manifest(
            "microphone",
            "manifest",
            r#"<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="org.shells1.companion.permission.READ_MICROPHONE_STATUS" />
<queries><provider android:authorities="org.shells1.companion.microphones" /><provider android:authorities="org.shells1.companion.fullscreen" /></queries>
<uses-feature android:name="android.hardware.microphone" android:required="false" />"#
                .into(),
        )?;
        println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
        println!("cargo:rustc-link-arg=-Wl,-z,common-page-size=16384");
    }
    tauri_build::build();
    Ok(())
}
