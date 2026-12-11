use app_api::prepared_remote::{PreparedRemote, QueueEdit, RemoteAction};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Query, Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{
        IntoResponse, Response, Sse,
        sse::{Event, KeepAlive},
    },
    routing::{get, post},
};
use futures_util::{StreamExt, stream};
use serde::Deserialize;
use std::{
    convert::Infallible,
    net::{IpAddr, SocketAddr},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use tauri::AppHandle;

const PORT: u16 = 64449;
const COOKIE: &str = "nightingale_player_remote";

pub(super) struct Server {
    token: Option<Arc<str>>,
    running: Arc<AtomicBool>,
}
impl Server {
    pub(super) fn available(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }
    pub(super) fn url(&self, address: Option<&str>) -> Option<String> {
        if !self.available() {
            return None;
        }
        Some(format!(
            "http://{}:{PORT}/#pair={}",
            address?,
            self.token.as_ref()?
        ))
    }
}

#[derive(Clone)]
struct HttpState {
    app: AppHandle,
    remote: PreparedRemote,
    token: Arc<str>,
}

pub(super) async fn start(app: AppHandle, remote: PreparedRemote) -> Server {
    let Ok(listener) = tokio::net::TcpListener::bind((std::net::Ipv4Addr::UNSPECIFIED, PORT)).await
    else {
        return Server {
            token: None,
            running: Arc::new(AtomicBool::new(false)),
        };
    };
    let token: Arc<str> = rand::random::<[u8; 16]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
        .into();
    let state = HttpState {
        app,
        remote,
        token: token.clone(),
    };
    let state_for_failure = (state.remote.clone(), state.app.clone());
    let router = Router::new()
        .route("/", get(index))
        .route("/main.js", get(script))
        .route("/style.css", get(styles))
        .route("/favicon.ico", get(|| async { StatusCode::NO_CONTENT }))
        .route("/pair", post(pair))
        .route("/api/state", get(snapshot))
        .route("/api/events", get(events))
        .route("/api/library", get(library))
        .route("/api/queue", get(queue).post(edit_queue))
        .route("/api/action", post(action))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .layer(middleware::from_fn_with_state(state.clone(), protect))
        .with_state(state);
    let running = Arc::new(AtomicBool::new(true));
    let running_task = running.clone();
    let failure_app = state_for_failure;
    tauri::async_runtime::spawn(async move {
        if axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .is_err()
        {
            running_task.store(false, Ordering::Relaxed);
            failure_app.0.set_host(false, String::new());
            use tauri::Emitter;
            if failure_app.1.emit("prepared-remote-ready", ()).is_err() {
                failure_app.0.set_host(false, String::new());
            }
        }
    });
    Server {
        token: Some(token),
        running,
    }
}

type ApiResult<T> = Result<T, (StatusCode, Json<serde_json::Value>)>;
fn bad_request(message: impl AsRef<str>) -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::BAD_REQUEST,
        Json(serde_json::json!({"error":message.as_ref()})),
    )
}

fn token_matches(left: &str, right: &str) -> bool {
    left.len() == right.len()
        && left
            .as_bytes()
            .iter()
            .zip(right.as_bytes())
            .fold(0_u8, |diff, (a, b)| diff | (a ^ b))
            == 0
}

async fn protect(State(state): State<HttpState>, request: Request, next: Next) -> Response {
    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or_default();
    let valid_host = host.parse::<SocketAddr>().is_ok_and(|address| {
        address.port() == PORT
            && matches!(address.ip(),IpAddr::V4(ip) if !ip.is_unspecified() && !ip.is_multicast())
    });
    let origin = request
        .headers()
        .get(header::ORIGIN)
        .and_then(|h| h.to_str().ok());
    if !valid_host
        || origin.is_some_and(|origin| origin != format!("http://{host}"))
        || (request.method() == axum::http::Method::POST && origin.is_none())
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let path = request.uri().path();
    if path.starts_with("/api/") {
        let cookie = request
            .headers()
            .get(header::COOKIE)
            .and_then(|h| h.to_str().ok())
            .unwrap_or_default()
            .split(';')
            .filter_map(|pair| pair.trim().split_once('='))
            .find(|(name, _)| *name == COOKIE)
            .map(|(_, value)| value)
            .unwrap_or_default();
        if !token_matches(cookie, &state.token) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }
    if request.method() == axum::http::Method::POST
        && request
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|h| h.to_str().ok())
            .is_none_or(|value| value != "application/json")
    {
        return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
    }
    let mut response = next.run(request).await;
    for (name, value) in [
        (
            "content-security-policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        ),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("cache-control", "no-store"),
        ("x-frame-options", "DENY"),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Pair {
    token: String,
}
async fn pair(State(state): State<HttpState>, Json(pair): Json<Pair>) -> Response {
    if !token_matches(&pair.token, &state.token) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    match HeaderValue::from_str(&format!(
        "{COOKIE}={}; Path=/; HttpOnly; SameSite=Strict",
        state.token
    )) {
        Ok(value) => {
            response.headers_mut().insert(header::SET_COOKIE, value);
            response
        }
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

fn asset(
    state: &HttpState,
    path: &str,
    content_type: &'static str,
    headers: &HeaderMap,
) -> Response {
    let gzip = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.split(',').any(|encoding| encoding.trim() == "gzip"));
    let compressed = if gzip && (path.ends_with(".js") || path.ends_with(".css")) {
        state
            .app
            .asset_resolver()
            .get(format!("{path}.gz"))
            .filter(|asset| asset.bytes.starts_with(&[0x1f, 0x8b]))
    } else {
        None
    };
    let encoded = compressed.is_some();
    match compressed.or_else(|| state.app.asset_resolver().get(path.to_string())) {
        Some(asset) => {
            let mut response =
                ([(header::CONTENT_TYPE, content_type)], asset.bytes).into_response();
            response
                .headers_mut()
                .insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
            if encoded {
                response
                    .headers_mut()
                    .insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
            }
            response
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}
async fn index(State(state): State<HttpState>, headers: HeaderMap) -> Response {
    asset(
        &state,
        "phone/index.html",
        "text/html; charset=utf-8",
        &headers,
    )
}
async fn script(State(state): State<HttpState>, headers: HeaderMap) -> Response {
    asset(
        &state,
        "phone/main.js",
        "text/javascript; charset=utf-8",
        &headers,
    )
}
async fn styles(State(state): State<HttpState>, headers: HeaderMap) -> Response {
    asset(
        &state,
        "phone/style.css",
        "text/css; charset=utf-8",
        &headers,
    )
}
async fn snapshot(State(state): State<HttpState>) -> impl IntoResponse {
    Json(state.remote.state())
}

async fn events(State(state): State<HttpState>) -> Response {
    let Ok(subscription) = state.remote.subscribe() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let initial = stream::once(async move {
        Ok::<Event, Infallible>(
            Event::default()
                .json_data(state.remote.state())
                .unwrap_or_else(|_| Event::default().data("{}")),
        )
    });
    let updates = stream::unfold(subscription, |mut subscription| async move {
        let snapshot = subscription.changed().await?;
        Some((
            Ok::<Event, Infallible>(
                Event::default()
                    .json_data(snapshot)
                    .unwrap_or_else(|_| Event::default().data("{}")),
            ),
            subscription,
        ))
    });
    Sse::new(initial.chain(updates))
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(20)))
        .into_response()
}

#[derive(Deserialize)]
struct Search {
    #[serde(default)]
    search: String,
    #[serde(default)]
    offset: usize,
}
async fn library(
    State(state): State<HttpState>,
    Query(search): Query<Search>,
) -> ApiResult<impl IntoResponse> {
    crate::import::worker(move || state.remote.library_page(&search.search, search.offset))
        .await
        .map(Json)
        .map_err(bad_request)
}
async fn queue(
    State(state): State<HttpState>,
    Query(search): Query<Search>,
) -> ApiResult<impl IntoResponse> {
    crate::import::worker(move || state.remote.queue_page(&search.search, search.offset))
        .await
        .map(Json)
        .map_err(bad_request)
}
async fn edit_queue(
    State(state): State<HttpState>,
    Json(edit): Json<QueueEdit>,
) -> ApiResult<impl IntoResponse> {
    crate::import::worker(move || state.remote.edit(edit).map(|_| ()))
        .await
        .map(|()| StatusCode::NO_CONTENT)
        .map_err(bad_request)
}
async fn action(
    State(state): State<HttpState>,
    Json(action): Json<RemoteAction>,
) -> ApiResult<impl IntoResponse> {
    state
        .remote
        .request(action)
        .await
        .map(|()| StatusCode::NO_CONTENT)
        .map_err(bad_request)
}
