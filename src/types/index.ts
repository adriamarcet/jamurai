export interface AudioTrack {
  buffer: AudioBuffer;
  blob: Blob;
  url: string;
  index: number;
  customName?: string;  // Optional custom name for the track
}

export interface AudioProcessingConfig {
  silenceThreshold: number;  // in dB
  silenceDuration: number;  // in ms
}

export interface StatusMessage {
  text: string;
  timestamp: number;
}

export interface ProcessingStatus {
  isProcessing: boolean;
  currentMessage: string;
  messageHistory: StatusMessage[];
} 