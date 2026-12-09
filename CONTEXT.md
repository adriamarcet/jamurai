# JAMurai Domain Context

## Glossary

### Source Audio
The original long audio file provided by the user to be processed and split into smaller segments.

### Audio Chunk
A smaller segment of audio generated from the **Source Audio** based on silence detection or manual adjustments.

### Silence Detection
The automated process of identifying segments within the **Source Audio** based on specific volume and duration criteria.

### Silence Threshold
The volume level (typically in decibels) below which audio is considered silence. **Note:** This must be explained to the user via UI tooltips or guides (e.g., -20dB = very quiet background noise, -40dB = near total silence).

### Silence Duration
The minimum continuous time that audio must remain below the **Silence Threshold** to be considered a split point.

### Export Package
A compressed ZIP file containing the final selection of **Audio Chunks**, named according to the format `YYYYMMDD_<initial_filename>_cut<index>.<ext>`.

### Chunk Waveform
A visual representation of an **Audio Chunk**'s amplitude over time.

### Interactive Cut Region
A visual area on the waveform that can be adjusted by the user (dragging markers) to fine-tune the start and end points of a specific **Audio Chunk**.

### Local Processing Assurance
The explicit communication to the user that their audio data remains local and is never uploaded to a server, ensuring privacy and speed.

### Session Reset
A functionality that clears all current **Audio Chunks** and the **Source Audio**, returning the application to its initial state to process a new file.

### Source Format Preservation
The requirement that each **Audio Chunk** must be exported in the same file format as the original **Source Audio**.

## Design Requirements

- **Theme**: Dark and elegant "Samurai" aesthetic.
- **Animations**: None (as per user request).
- **Accessibility**: Must meet high contrast ratios and be fully accessible via keyboard/screen readers.
- **Responsiveness**: Mobile-first approach, fully functional on smartphones.
- **Transparency**: Include a FAQ section explaining file limits, supported formats (MP3, WAV, M4A, AAC, FLAC, OGG, AIFF, WMA, Opus), and the local processing nature of the app.
