// ==============================================================================
// SMART ATTENDANCE - AUDIO NOTIFICATION MANAGER
// MAX98357A I2S Mono Audio Driver & FreeRTOS Non-Blocking Event Playback
// ==============================================================================
#pragma once

#include <Arduino.h>

// Event types for smart attendance audio notifications
enum AudioEvent {
  AUDIO_EVT_NONE = 0,
  AUDIO_EVT_BOOT_STARTUP,        // Event A: Startup beep (boot confirmation)
  AUDIO_EVT_SESSION_ACTIVATED,   // Event B: Speech "Session activated."
  AUDIO_EVT_SESSION_GOING_TO_END,// Event C: Speech "Session going to end." (20s warning)
  AUDIO_EVT_SESSION_ENDED,       // Event D: Speech "Session ended."
  AUDIO_EVT_ATTENDANCE_SUCCESS,  // Event E: Single crisp confirmation beep (attendance committed)
  AUDIO_EVT_SPEAKER_TEST         // Diagnostic test tone
};

// Hardware Pin Configuration
// MAX98357A I2S Digital Amplifier
#define I2S_BCLK_PIN  26
#define I2S_LRC_PIN   25
#define I2S_DIN_PIN   27

// Initialize the I2S hardware peripheral and the FreeRTOS audio worker task
bool initAudioManager();

// Queue an audio event safely without blocking the caller.
// Optional deduplicationKey ensures an identical event is never played more than once.
bool playAudioEvent(AudioEvent event, const char* deduplicationKey = nullptr, bool highPriority = false);

// Direct test function to verify hardware and asset playback safely
bool playAudioTest(int testType);

// Check if I2S hardware initialized successfully
bool isAudioInitialized();

// Check if audio is currently playing
bool isAudioPlaying();

// Set global software volume factor (0.0 to 1.0, default 0.85f for clean loud output)
void setAudioVolume(float vol);
float getAudioVolume();
