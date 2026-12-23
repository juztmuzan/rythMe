# Speaks each word of score.json with a voice built into Windows, one WAV per word. music.py turns them into the sung vocoder part.
param([Parameter(Mandatory)][string]$Out)
Add-Type -AssemblyName System.Speech
New-Item -ItemType Directory -Force $Out | Out-Null
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoice('Microsoft Zira Desktop'); $voice.Rate = -4
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, 'Sixteen', 'Mono')
$words = (Get-Content (Join-Path $PSScriptRoot 'score.json') -Raw | ConvertFrom-Json).words.text | ForEach-Object { $_.Trim(',').ToLower() } | Sort-Object -Unique
foreach ($w in $words) { $voice.SetOutputToWaveFile((Join-Path $Out "$w.wav"), $format); $voice.Speak($w) }
$voice.Dispose(); "$($words.Count) words"
