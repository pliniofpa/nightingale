mod folders;
mod fullscreen;
mod import;
mod media;
mod microphone_status;
mod queue;
mod remote;

use app_core::prepared::PreparedLibrary;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(folders::plugin())
        .plugin(fullscreen::plugin())
        .plugin(microphone_status::plugin())
        .manage(import::ImportState::default())
        .plugin(remote::plugin())
        .invoke_handler(tauri::generate_handler![
            fullscreen::prepared_fullscreen,
            remote::prepared_remote_info,
            remote::set_prepared_remote_host,
            remote::publish_prepared_playback,
            remote::acknowledge_prepared_remote,
            remote::get_prepared_song,
            queue::load_prepared_queue,
            queue::add_prepared_queue_entry,
            queue::move_prepared_queue_entry,
            queue::remove_prepared_queue_entry,
            queue::clear_prepared_queue,
            queue::take_prepared_queue_entry,
            microphone_status::prepared_microphone_status,
            import::list_prepared_songs,
            import::query_prepared_songs,
            folders::import_prepared_folder,
            import::begin_prepared_import,
            import::append_prepared_file,
            import::finish_prepared_import,
            import::cancel_prepared_import,
            import::remove_prepared_song,
        ])
        .register_asynchronous_uri_scheme_protocol("prepared", |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(media::respond(&app, &request));
            });
        })
        .setup(|app| {
            let library = PreparedLibrary::new(app.path().app_data_dir()?.join("songs"))?;
            let staging = library.staging_path();
            if staging.exists() {
                std::fs::remove_dir_all(staging)?;
            }
            app.manage(library.clone());
            remote::start(app.handle(), library);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Could not start Nightingale Player");
}
