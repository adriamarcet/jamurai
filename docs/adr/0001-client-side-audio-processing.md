# ADR 0001: Client-Side Audio Processing

## Status
Accepted

## Context
The application needs to process large audio files (recorded rehearsal sessions) and split them into smaller chunks. Historically, this has been done server-side, requiring the user to upload large files, which incurs significant latency and server costs.

## Decision
We will implement the entire audio processing logic (splitting, previewing, and ZIP generation) on the client-side using modern Web APIs.

### Technologies:
- **Web Audio API**: For decoding and slicing audio data.
- **WaveSurfer.js**: For visual waveform representation and playback control.
- **JSZip**: For generating the final export package in the browser.

## Consequences

### Positive:
- **Privacy**: User audio never leaves their machine.
- **Speed**: No upload/download time for the processing phase.
- **Cost**: Zero server-side processing costs.
- **Scalability**: Scaling is handled by the client's hardware.

### Negative:
- **Hardware Dependency**: Performance depends on the user's browser and RAM (large files may struggle on low-end devices).
- **Format Support**: Limited to what the browser's `AudioContext` and `MediaRecorder` support (though modern browsers are quite robust).
