Absolutely. Since you’re handing the implementation to Cursor, the key context is to make it understand exactly where the video originates, what format we want, and what the downstream system needs to do with it.

You can give Cursor this as the project context:

Project Context — Meta Ray-Ban → World Model → MIDI-Reactive World

We are building a real-time spatial world-generation system driven by two inputs: live first-person camera footage from Meta Ray-Ban Meta Gen 1 glasses and MIDI music data.

The Ray-Ban Meta glasses are already successfully connected to an Android phone using Meta’s Wearables Device Access Toolkit (DAT) 0.9.0. We are using Meta’s official Android CameraAccess sample as the foundation, and the glasses’ camera feed is already working on the Android device.

The pipeline we want to build is:

Ray-Ban Meta Gen 1
        │
        │ camera
        ▼
Android Phone
        │
        │ Meta Wearables DAT 0.9.0
        ▼
VideoFrame stream
        │
        │ low-latency transport
        ▼
Our Backend / Stream Server
        │
        ├───────────────┐
        │               │
        ▼               ▼
   World Model       Web Client
        │
        ▼
World representation
        │
        │ + MIDI data
        ▼
Reactor / Generative Models
        │
        ▼
Real-time generated world

Camera input

The camera source is not the Android phone’s camera.

It is:

Ray-Ban Meta Gen 1 → Meta DAT → Android → VideoFrame

The Android application is already receiving the glasses camera feed successfully.

We should therefore tap into the DAT camera stream before the frame is rendered to the Android preview.

Do NOT screen-record the Android preview.

Do NOT use Instagram/Facebook Live.

Do NOT use a phone camera.

We want the actual frames delivered by the DAT camera API.

The current DAT version is 0.9.0, so use the current API rather than old DAT tutorials. The older addStream() API should not be assumed; the current camera API is based around addCamera() and the camera stream.

Transport

We need to transport the camera frames from Android to our backend/web application.

For the first working prototype, use a binary WebSocket connection.

Architecture:

DAT VideoFrame
      ↓
Frame processor
      ↓
Encode/compress
      ↓
Binary WebSocket
      ↓
Backend
      ↓
World-model pipeline

Do not base64 encode frames inside JSON unless there is a compelling reason.

Prefer binary WebSocket messages.

Send lightweight metadata separately or in a small header containing things such as:

frame_id
timestamp
width
height
pixel format / encoding

The timestamp is important because the world model and MIDI stream need to remain temporally aligned.

Prototype priority

The first milestone is NOT maximum visual quality.

The first milestone is:

Get a continuous, low-latency stream of actual glasses camera frames from Android into the backend.

We need to be able to inspect:

* FPS
* resolution
* frame timestamps
* end-to-end latency
* dropped frames
* encoding latency
* bandwidth

We should build instrumentation for these from the beginning.

World-model input

The backend will ultimately feed the camera frames into a world model / spatial understanding model.

The model should receive a temporally ordered stream rather than isolated unrelated images.

Conceptually:

Frame t-2
Frame t-1
Frame t
Frame t+1
...

The system should preserve timestamps so the model can reason about movement and temporal changes.

If the selected world model requires RGB images rather than compressed video, decode the incoming stream at the appropriate boundary. Do not repeatedly encode/decode unnecessarily.

The implementation should keep the transport layer independent from the world-model provider so we can swap models later.

MIDI input

The second input is a live MIDI stream.

MIDI events should also have timestamps:

timestamp
note
velocity
channel
note_on / note_off
CC / control data if available

The camera stream and MIDI stream need to be synchronized on a common clock.

Conceptually:

Camera timestamp ───────────────┐
                                ├──► synchronized state
MIDI timestamp ─────────────────┘

The MIDI data will influence the generated world.

Examples:

* MIDI note → environmental event
* velocity → intensity
* note frequency/pitch → visual characteristics
* note duration → persistence of an effect
* rhythm → animation/movement
* multiple simultaneous notes → multiple environmental elements
* MIDI channels → different world layers

The exact mapping should remain configurable rather than hardcoded.

Generated world

The goal is not simply to put a visualizer over the camera.

The world model should understand the physical environment and use it as the foundation for a generated/modified spatial world.

For example:

Physical environment
        ↓
Spatial understanding
        ↓
Objects / geometry / depth / movement
        ↓
World representation
        +
MIDI interpretation
        ↓
Generative/Reactor models
        ↓
Evolving digital environment

The generated world should react continuously rather than generating a completely independent scene for every frame.

We care about temporal consistency.

Objects should not randomly change identity, geometry, or position every frame.

Important engineering requirements

Design the system so these components are independent:

Android Camera Client
        ↓
Transport Layer
        ↓
Stream Server
        ↓
World Model Adapter
        ↓
MIDI Synchronization
        ↓
Generative/Reactor Layer
        ↓
Web Renderer

The Android client should primarily be responsible for:

1. Connecting to the glasses.
2. Receiving DAT video frames.
3. Timestamping them.
4. Encoding them appropriately.
5. Sending them to the backend.
6. Reporting connection/FPS/latency statistics.

The Android app should not contain the world-model logic.

The backend should be responsible for:

1. Receiving frames.
2. Validating frame order/timestamps.
3. Managing the live stream.
4. Feeding frames into the world-model adapter.
5. Receiving MIDI events.
6. Synchronizing camera + MIDI.
7. Sending generated-world state/results to the web client.

The web client should be responsible for:

1. Rendering the generated world.
2. Displaying live state.
3. Visualizing latency/FPS/debug information during development.
4. Never becoming the source of truth for the camera stream.

Important architectural decision

For the prototype:

Android → Backend = WebSocket

For:

Backend → Browser

we can initially use WebSocket as well if we’re sending generated state/frames, but if we eventually need true high-quality real-time video or interactive spatial streaming, evaluate WebRTC.

Do not prematurely introduce WebRTC if WebSocket is sufficient for the first end-to-end prototype.

First implementation target

Before implementing the full world-generation system, get this working:

Ray-Ban Meta
      ↓
DAT 0.9.0
      ↓
Android VideoFrame
      ↓
Binary WebSocket
      ↓
Backend
      ↓
Backend logs:
frame_id: 18273
timestamp: ...
resolution: ...
fps: ~24
latency: ...

Then expose the stream to the world-model adapter.

Only after that should we integrate the Reactor/generative models.

Critical constraint

Do not replace the existing working Meta DAT CameraAccess implementation.

Extend it.

The glasses → Android portion is already working. Preserve that functionality and add the networking/streaming layer around the existing VideoFrame pipeline.