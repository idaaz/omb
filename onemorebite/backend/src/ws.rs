use socketioxide::{
    extract::{Data, SocketRef},
    layer::SocketIoLayer,
    SocketIo,
};
use serde_json::Value;

pub fn create_ws_layer() -> (SocketIoLayer, SocketIo) {
    let (layer, io) = SocketIo::new_layer();
    
    io.ns("/", |socket: SocketRef| {
        println!("Socket connected: {}", socket.id);

        socket.on("join_outlet", |socket: SocketRef, Data::<String>(outlet_id)| {
            let _ = socket.leave_all();
            let _ = socket.join(outlet_id.clone());
            println!("Socket {} joined outlet room: {}", socket.id, outlet_id);
        });

        socket.on("join_user", |socket: SocketRef, Data::<String>(user_id)| {
            let _ = socket.join(user_id.clone());
            println!("Socket {} joined user room: {}", socket.id, user_id);
        });
    });

    (layer, io)
}
