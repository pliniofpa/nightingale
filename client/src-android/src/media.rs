use app_core::prepared::PreparedLibrary;
use tauri::Manager;
use tauri::http::{Method, Request, Response, StatusCode};

pub(crate) fn respond(app: &tauri::AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let origin = request
        .headers()
        .get("Origin")
        .and_then(|value| value.to_str().ok());
    let dev_origin = app
        .config()
        .build
        .dev_url
        .as_ref()
        .map(|url| url.origin().ascii_serialization());
    let allowed = origin.filter(|value| {
        matches!(
            *value,
            "http://tauri.localhost" | "https://tauri.localhost" | "tauri://localhost"
        ) || (cfg!(debug_assertions) && dev_origin.as_deref() == Some(*value))
    });
    if origin.is_some() && allowed.is_none() {
        let mut denied = Response::new(Vec::new());
        *denied.status_mut() = StatusCode::FORBIDDEN;
        return denied;
    }
    let mut builder = Response::builder()
        .header(
            "Access-Control-Allow-Origin",
            allowed.unwrap_or("http://tauri.localhost"),
        )
        .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        .header("Access-Control-Allow-Headers", "Range")
        .header(
            "Access-Control-Expose-Headers",
            "Content-Range, Accept-Ranges, Content-Length",
        )
        .header("Cache-Control", "no-store");
    let response = if request.method() == Method::OPTIONS {
        builder.status(StatusCode::NO_CONTENT).body(Vec::new())
    } else if request.method() != Method::GET && request.method() != Method::HEAD {
        builder
            .status(StatusCode::METHOD_NOT_ALLOWED)
            .body(Vec::new())
    } else {
        let mut parts = request.uri().path().trim_start_matches('/').split('/');
        let id = parts.next().unwrap_or_default();
        let kind = parts.next().unwrap_or_default();
        let range = request.headers().get("Range").and_then(|h| h.to_str().ok());
        let media = app.state::<PreparedLibrary>().read_media(
            id,
            kind,
            range,
            request.method() == Method::HEAD,
        );
        match media {
            Ok(media) if parts.next().is_none() => {
                builder = builder
                    .header("Content-Type", media.mime)
                    .header("Accept-Ranges", "bytes")
                    .header("Content-Length", (media.end - media.start + 1).to_string());
                if media.partial {
                    builder = builder.status(StatusCode::PARTIAL_CONTENT).header(
                        "Content-Range",
                        format!("bytes {}-{}/{}", media.start, media.end, media.length),
                    );
                }
                builder.body(media.bytes)
            }
            _ => builder.status(StatusCode::NOT_FOUND).body(Vec::new()),
        }
    };
    response.unwrap_or_else(|_| Response::new(Vec::new()))
}
