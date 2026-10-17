# ==============================================================================
# SMART ATTENDANCE - REPRODUCIBLE AUDIO ASSET GENERATOR
# Generates compact 16kHz 16-bit Mono PCM audio headers for ESP32 flash
# Uses Microsoft SAPI with peak normalization to ~32,000 for crystal-clear playback
# ==============================================================================

param(
    [string]$OutputDir = "$PSScriptRoot"
)

Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.Rate = 0
$synth.Volume = 100

# Select high-clarity voice if available (e.g. Zira or David)
$voices = $synth.GetInstalledVoices()
foreach ($v in $voices) {
    if ($v.VoiceInfo.Name -match "Zira") {
        $synth.SelectVoice($v.VoiceInfo.Name)
        Write-Host "Selected Voice: $($v.VoiceInfo.Name)"
        break
    }
}

$phrases = [ordered]@{
    "SESSION_ACTIVATED"    = "Session activated."
    "SESSION_GOING_TO_END" = "Session going to end."
    "SESSION_ENDED"        = "Session ended."
}

$tempWavDir = Join-Path $OutputDir "temp_wavs"
if (-not (Test-Path $tempWavDir)) {
    New-Item -ItemType Directory -Path $tempWavDir -Force | Out-Null
}

$headerFile = Join-Path $OutputDir "audio_assets.h"
$sbAll = [System.Text.StringBuilder]::new(600000)

[void]$sbAll.AppendLine("// ==============================================================================")
[void]$sbAll.AppendLine("// AUTOMATICALLY GENERATED AUDIO ASSETS (16kHz, 16-bit Mono PCM)")
[void]$sbAll.AppendLine("// Embedded in Flash / PROGMEM for completely offline playback")
[void]$sbAll.AppendLine("// Peak Normalized to ~32,000 amplitude for MAX98357A I2S Amplifier")
[void]$sbAll.AppendLine("// ==============================================================================")
[void]$sbAll.AppendLine("#pragma once")
[void]$sbAll.AppendLine("#include <Arduino.h>")
[void]$sbAll.AppendLine("")

foreach ($item in $phrases.GetEnumerator()) {
    $key = $item.Key
    $text = $item.Value
    $wavPath = Join-Path $tempWavDir "$key.wav"

    $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $synth.SetOutputToWaveFile($wavPath, $format)
    $synth.Speak($text)
    $synth.SetOutputToNull()

    $bytes = [System.IO.File]::ReadAllBytes($wavPath)
    $dataOffset = 44
    for ($i = 0; $i -lt ($bytes.Length - 4); $i++) {
        if ($bytes[$i] -eq 100 -and $bytes[$i+1] -eq 97 -and $bytes[$i+2] -eq 116 -and $bytes[$i+3] -eq 97) {
            $dataOffset = $i + 8
            break
        }
    }

    $rawCount = [int](($bytes.Length - $dataOffset) / 2)
    $rawSamples = [int16[]]::new($rawCount)
    for ($s = 0; $s -lt $rawCount; $s++) {
        $rawSamples[$s] = [BitConverter]::ToInt16($bytes, $dataOffset + $s * 2)
    }

    # Find start and end trimming silence (< 300)
    $startIdx = 0
    while ($startIdx -lt $rawCount -and [Math]::Abs([int]$rawSamples[$startIdx]) -lt 300) { $startIdx++ }
    $endIdx = $rawCount - 1
    while ($endIdx -gt $startIdx -and [Math]::Abs([int]$rawSamples[$endIdx]) -lt 300) { $endIdx-- }

    $startIdx = [Math]::Max(0, $startIdx - 160)
    $endIdx = [Math]::Min($rawCount - 1, $endIdx + 160)
    $trimmedCount = $endIdx - $startIdx + 1

    # Find peak amplitude for normalization
    $peak = 0
    for ($s = $startIdx; $s -le $endIdx; $s++) {
        $mag = [Math]::Abs([int]$rawSamples[$s])
        if ($mag -gt $peak) { $peak = $mag }
    }

    $scale = 1.0
    if ($peak -gt 0) {
        $scale = 32000.0 / $peak
    }
    Write-Host "Processed '$key' ('$text'): raw $rawCount -> trimmed $trimmedCount, peak $peak, scale factor $scale"

    [void]$sbAll.AppendLine("// Phrase: '$text'")
    [void]$sbAll.AppendLine("const uint32_t AUDIO_${key}_SAMPLE_RATE = 16000;")
    [void]$sbAll.AppendLine("const uint32_t AUDIO_${key}_SAMPLE_COUNT = $trimmedCount;")
    [void]$sbAll.AppendLine("const int16_t AUDIO_${key}_SAMPLES[] PROGMEM = {")

    $totalInArray = $endIdx - $startIdx + 1
    $curIdx = 0
    $lineSb = [System.Text.StringBuilder]::new(128)
    for ($s = $startIdx; $s -le $endIdx; $s++) {
        $normVal = [int]([Math]::Round($rawSamples[$s] * $scale))
        if ($normVal -gt 32767) { $normVal = 32767 }
        if ($normVal -lt -32768) { $normVal = -32768 }
        
        $curIdx++
        if ($curIdx -lt $totalInArray) {
            [void]$lineSb.Append("$normVal, ")
        } else {
            [void]$lineSb.Append("$normVal")
        }

        if (($curIdx % 16) -eq 0) {
            [void]$sbAll.AppendLine("  $($lineSb.ToString())")
            $lineSb.Clear()
        }
    }
    if ($lineSb.Length -gt 0) {
        [void]$sbAll.AppendLine("  $($lineSb.ToString())")
    }
    [void]$sbAll.AppendLine("};")
    [void]$sbAll.AppendLine("")
}

[System.IO.File]::WriteAllText($headerFile, $sbAll.ToString(), [System.Text.Encoding]::UTF8)
Write-Host "Successfully generated audio assets header: $headerFile"

# Clean up temporary WAV directory
Remove-Item -Path $tempWavDir -Recurse -Force -ErrorAction SilentlyContinue
