package com.mattwren.dashlight;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/** One serial connection to a paired adapter. Callbacks arrive on background threads. */
@SuppressLint("MissingPermission") // MainActivity checks before creating one
class BluetoothLink {
    interface Listener {
        void onOpen();

        /** A line for the connection log. */
        void onNote(String text);

        void onData(String text);

        /** Called once, unless close() was called first. */
        void onLost();
    }

    private interface SocketMaker {
        BluetoothSocket make() throws Exception;
    }

    private static final UUID SERIAL_PORT = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private final Listener listener;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private volatile BluetoothSocket socket;
    private volatile boolean closed;

    BluetoothLink(BluetoothDevice device, Listener listener) {
        this.listener = listener;
        new Thread(() -> run(device), "obd-reader").start();
    }

    private void run(BluetoothDevice device) {
        // Cheap adapters often reject the standard route, so fall back in order.
        SocketMaker[] routes = {
            () -> device.createRfcommSocketToServiceRecord(SERIAL_PORT),
            () -> device.createInsecureRfcommSocketToServiceRecord(SERIAL_PORT),
            () -> (BluetoothSocket) device.getClass().getMethod("createRfcommSocket", int.class).invoke(device, 1),
        };
        String[] names = {"standard", "insecure", "channel 1"};
        boolean connected = false;
        for (int i = 0; i < routes.length; i++) {
            if (closed) return;
            try {
                socket = routes[i].make();
                socket.connect();
                connected = true;
                listener.onNote("Bluetooth: connected, " + names[i]);
                break;
            } catch (Exception e) {
                if (!closed) listener.onNote("Bluetooth: " + names[i] + " failed: " + e);
                closeSocket();
            }
        }
        if (closed) {
            closeSocket();
            return;
        }
        if (connected) {
            listener.onOpen();
            read();
        }
        lost();
    }

    private void read() {
        byte[] buffer = new byte[1024];
        try {
            InputStream in = socket.getInputStream();
            int count;
            while ((count = in.read(buffer)) >= 0) {
                listener.onData(new String(buffer, 0, count, StandardCharsets.ISO_8859_1));
            }
        } catch (IOException e) {
            if (!closed) listener.onNote("Bluetooth: link dropped: " + e);
        }
    }

    void write(String text) {
        try {
            writer.execute(() -> {
                try {
                    socket.getOutputStream().write(text.getBytes(StandardCharsets.ISO_8859_1));
                } catch (IOException e) {
                    closeSocket(); // unblocks the reader, which reports the loss
                }
            });
        } catch (RejectedExecutionException e) {
            // already closed
        }
    }

    private synchronized void lost() {
        if (closed) return;
        close();
        listener.onLost();
    }

    synchronized void close() {
        closed = true;
        writer.shutdown();
        closeSocket();
    }

    private void closeSocket() {
        BluetoothSocket current = socket;
        if (current == null) return;
        try {
            current.close();
        } catch (IOException e) {
            // nothing left to close
        }
    }
}
