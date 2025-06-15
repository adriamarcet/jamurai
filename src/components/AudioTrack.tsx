import React, { useRef, useEffect, useState } from 'react';
import { AudioTrack as AudioTrackType } from '../types';
import { AudioVisualizer } from './AudioVisualizer';

interface AudioTrackProps {
  track: AudioTrackType;
  originalFileName: string;
  onDelete: (index: number) => void;
  onNameChange: (index: number, newName: string) => void;
}

export const AudioTrack: React.FC<AudioTrackProps> = ({
  track,
  originalFileName,
  onDelete,
  onNameChange
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [trackName, setTrackName] = useState(track.customName || `${originalFileName}_cut${track.index + 1}`);
  const visualizerContainerRef = useRef<HTMLDivElement>(null);
  const [visualizerWidth, setVisualizerWidth] = useState(0);
  const [currentPlaybackTime, setCurrentPlaybackTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);


  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handlePlay = () => {
      document.querySelectorAll('audio').forEach(otherAudio => {
        if (otherAudio !== audio && !otherAudio.paused) {
          otherAudio.pause();
        }
      });
      setIsPlaying(true);
    };

    const handlePause = () => {
      setIsPlaying(false);
    };

    const handleEnded = () => {
      setIsPlaying(false);
    };

    const handleTimeUpdate = () => setCurrentPlaybackTime(audio.currentTime);
    const handleLoadedMetadata = () => {
      setAudioDuration(audio.duration);
      setCurrentPlaybackTime(0); // Reset time for new track
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);

    // Initial check for duration if metadata already loaded
    if (audio.readyState >= 1) { // HAVE_METADATA or more
        handleLoadedMetadata();
    }

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, []);

  useEffect(() => {
    const currentRef = visualizerContainerRef.current;
    if (currentRef) {
      const resizeObserver = new ResizeObserver(entries => {
        if (entries[0] && entries[0].contentRect.width > 0) {
          setVisualizerWidth(entries[0].contentRect.width);
        }
      });
      resizeObserver.observe(currentRef);
      // Set initial width if available and positive
      if (currentRef.clientWidth > 0) {
        setVisualizerWidth(currentRef.clientWidth);
      }
      return () => resizeObserver.unobserve(currentRef);
    }
  }, [track.url]); // Re-run if track.url changes

  const handleSeek = (seekTime: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = seekTime;
      setCurrentPlaybackTime(seekTime); // Immediately update state for responsiveness
    }
  };

  const handleSkipForward = () => {
    if (audioRef.current) {
      audioRef.current.currentTime = Math.min(
        audioRef.current.currentTime + 10,
        audioRef.current.duration
      );
    }
  };

  const handleEditComplete = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      setIsEditing(false);
      onNameChange(track.index, trackName);
    }
  };

  return (
    <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-xl shadow-lg overflow-hidden transition-all duration-300 hover:shadow-xl">
      <div className="p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between space-y-3 sm:space-y-0 sm:space-x-3">
          <div className="flex items-center min-w-0 space-x-3">
            <div className="flex-shrink-0 w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
              <span className="text-blue-600 dark:text-blue-400 font-medium">
                {track.index + 1}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              {isEditing ? (
                <input
                  type="text"
                  value={trackName}
                  onChange={(e) => setTrackName(e.target.value)}
                  onKeyDown={handleEditComplete}
                  onBlur={() => setIsEditing(false)}
                  className="w-full font-medium text-gray-900 dark:text-white bg-transparent border-b border-blue-500 focus:outline-none"
                  autoFocus
                />
              ) : (
                <div className="flex items-center space-x-2">
                  <h4 className="font-medium text-gray-900 dark:text-white truncate">
                    {trackName}
                  </h4>
                  <button
                    onClick={() => setIsEditing(true)}
                    className="flex-shrink-0 inline-flex items-center space-x-1 p-1 text-gray-400 hover:text-blue-500 transition-colors"
                    title="Editar nombre"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                    </svg>
                    <span className="text-sm">Editar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center space-x-2 overflow-x-auto pb-2 sm:pb-0 -mx-4 sm:mx-0 px-4 sm:px-0">
            <button
              onClick={handleSkipForward}
              disabled={!isPlaying}
              className={`flex-shrink-0 inline-flex items-center space-x-1 px-3 py-2 rounded-full transition-all duration-200 ${
                isPlaying
                  ? 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400 hover:bg-blue-200 dark:hover:bg-blue-800'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed'
              }`}
              title="Avanzar 10 segundos"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-sm">10s</span>
            </button>
            <a
              href={track.url}
              download={`${trackName}.wav`}
              className="flex-shrink-0 inline-flex items-center space-x-1 px-3 py-2 bg-green-100 dark:bg-green-900 rounded-full text-green-600 dark:text-green-400 hover:bg-green-200 dark:hover:bg-green-800 transition-all duration-200"
              title="Descargar pista"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span className="text-sm">Descargar</span>
            </a>
            <button
              onClick={() => onDelete(track.index)}
              className="flex-shrink-0 inline-flex items-center space-x-1 px-3 py-2 bg-red-100 dark:bg-red-900 rounded-full text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-800 transition-all duration-200"
              title="Eliminar pista"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              <span className="text-sm">Quitar</span>
            </button>
          </div>
        </div>

        {/* New Visualizer Wrapper for dynamic width */}
        <div ref={visualizerContainerRef} className="w-full">
          {track.url && visualizerWidth > 0 && (
            <AudioVisualizer
              audioSrc={track.url}
              width={visualizerWidth}
              height={100} // Keep height fixed for now, or make it dynamic later
              waveColor="rgb(0, 255, 127)"
              backgroundColor="rgb(25, 75, 125)"
              currentTime={currentPlaybackTime}
              duration={audioDuration}
              onSeek={handleSeek}
            />
          )}
        </div>

        <audio
          ref={audioRef}
          controls
          className="w-full h-8 audio-player"
          src={track.url}
        />
      </div>
    </div>
  );
}; 