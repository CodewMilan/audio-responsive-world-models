package com.nadakai.camera

import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.media.Image
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Drop this into the existing Meta DAT CameraAccess app.
 * Do not replace the working glasses → Android path.
 *
 * In the DAT VideoFrame / Image callback (addCamera, not addStream):
 *
 *   sender.sendImage(image)
 *
 * Mac must be on the same Wi-Fi. URL:
 *   ws://MAC_LAN_IP:3001/camera?role=phone
 */
class DatCameraSender(
    private val wsUrl: String,
) {
    private val client = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()
    private val socket: WebSocket = client.newWebSocket(
        Request.Builder().url(wsUrl).build(),
        object : WebSocketListener() {},
    )
    private val frameIds = AtomicInteger(1)

    fun sendImage(image: Image) {
        val started = System.nanoTime()
        val jpeg = jpegFromYuv420(image) ?: return
        val encodeMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
        sendJpeg(jpeg, image.width, image.height, encodeMs)
    }

    fun sendJpeg(jpeg: ByteArray, width: Int, height: Int, encodeMs: Long = 0) {
        val packet = encodeNkc1(
            frameId = frameIds.getAndIncrement(),
            timestampUs = System.nanoTime() / 1000L,
            width = width,
            height = height,
            encodeLatencyMs = encodeMs.toInt().coerceAtLeast(0),
            jpeg = jpeg,
        )
        socket.send(packet.toByteString())
    }

    fun close() {
        socket.close(1000, "done")
        client.dispatcher.executorService.shutdown()
    }

    companion object {
        private val MAGIC = byteArrayOf(0x4E, 0x4B, 0x43, 0x31) // NKC1
        private const val HEADER_SIZE = 32
        private const val ENC_JPEG: Byte = 1

        fun encodeNkc1(
            frameId: Int,
            timestampUs: Long,
            width: Int,
            height: Int,
            encodeLatencyMs: Int,
            jpeg: ByteArray,
        ): ByteArray {
            val out = ByteArray(HEADER_SIZE + jpeg.size)
            val buf = ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN)
            buf.put(MAGIC)
            buf.putInt(frameId)
            buf.putLong(timestampUs)
            buf.putShort(width.toShort())
            buf.putShort(height.toShort())
            buf.put(ENC_JPEG)
            buf.put(0)
            buf.putShort(0)
            buf.putInt(jpeg.size)
            buf.putInt(encodeLatencyMs)
            buf.put(jpeg)
            return out
        }

        fun jpegFromYuv420(image: Image, quality: Int = 60): ByteArray? {
            if (image.format != ImageFormat.YUV_420_888) return null
            val yuv = nv21FromYuv420(image) ?: return null
            val yuvImage = YuvImage(yuv, ImageFormat.NV21, image.width, image.height, null)
            val stream = ByteArrayOutputStream()
            yuvImage.compressToJpeg(Rect(0, 0, image.width, image.height), quality, stream)
            return stream.toByteArray()
        }

        private fun nv21FromYuv420(image: Image): ByteArray? {
            val y = image.planes.getOrNull(0) ?: return null
            val u = image.planes.getOrNull(1) ?: return null
            val v = image.planes.getOrNull(2) ?: return null
            val width = image.width
            val height = image.height
            val out = ByteArray(width * height * 3 / 2)
            copyPlane(y.buffer, y.rowStride, y.pixelStride, width, height, out, 0)
            var offset = width * height
            val chromaH = height / 2
            val chromaW = width / 2
            val vRow = v.rowStride
            val uRow = u.rowStride
            val vPix = v.pixelStride
            val uPix = u.pixelStride
            val vBuf = v.buffer
            val uBuf = u.buffer
            for (row in 0 until chromaH) {
                for (col in 0 until chromaW) {
                    out[offset++] = vBuf.get(row * vRow + col * vPix)
                    out[offset++] = uBuf.get(row * uRow + col * uPix)
                }
            }
            return out
        }

        private fun copyPlane(
            src: ByteBuffer,
            rowStride: Int,
            pixelStride: Int,
            width: Int,
            height: Int,
            dst: ByteArray,
            dstOffset: Int,
        ) {
            var out = dstOffset
            for (row in 0 until height) {
                var col = 0
                while (col < width) {
                    dst[out++] = src.get(row * rowStride + col * pixelStride)
                    col++
                }
            }
        }
    }
}
