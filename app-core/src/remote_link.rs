use std::net::{IpAddr, Ipv4Addr, UdpSocket};

const QR_QUIET_MODULES: i64 = 4;

pub fn lan_ip() -> Option<IpAddr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((Ipv4Addr::new(8, 8, 8, 8), 80)).ok()?;
    let address = socket.local_addr().ok()?.ip();

    (!address.is_loopback() && !address.is_unspecified()).then_some(address)
}

pub fn qr_svg(data: &str) -> Result<String, String> {
    let code = qrcode::QrCode::new(data.as_bytes()).map_err(|error| error.to_string())?;
    let colors = code.to_colors();
    let width = code.width() as i64;
    let side = width + QR_QUIET_MODULES * 2;

    let mut path = String::new();
    for (index, color) in colors.iter().enumerate() {
        if *color != qrcode::types::Color::Dark {
            continue;
        }
        let x = (index as i64 % width) + QR_QUIET_MODULES;
        let y = (index as i64 / width) + QR_QUIET_MODULES;
        path.push_str(&format!("M{x} {y}h1v1h-1z"));
    }

    Ok(format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side} {side}" shape-rendering="crispEdges"><rect width="{side}" height="{side}" fill="#fff"/><path d="{path}" fill="#000"/></svg>"##
    ))
}
