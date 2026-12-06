$ErrorActionPreference = 'Stop'
$voiceAssets = Join-Path $PSScriptRoot '..\components\app_sound\assets'
New-Item -ItemType Directory -Path $voiceAssets -Force | Out-Null
Add-Type -AssemblyName System.Speech
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$synth.SelectVoice('Microsoft Huihui Desktop')
$format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono
)
$phrases = @{
    wake = '我醒啦。'
    saved = '资料已经收进 LEEF 了。'
    found = '找到相关图片啦。'
}
foreach ($name in $phrases.Keys) {
    $stream = [System.IO.MemoryStream]::new()
    $synth.SetOutputToAudioStream($stream, $format)
    $synth.Speak($phrases[$name])
    $synth.SetOutputToNull()
    $bytes = $stream.ToArray()
    $stream.Dispose()
    $found = $false
    $offset = 12
    while ($offset + 8 -le $bytes.Length) {
        $chunk = [System.Text.Encoding]::ASCII.GetString($bytes, $offset, 4)
        $size = [BitConverter]::ToInt32($bytes, $offset + 4)
        if ($chunk -eq 'data') {
            $pcm = New-Object byte[] $size
            [Array]::Copy($bytes, $offset + 8, $pcm, 0, $size)
            [System.IO.File]::WriteAllBytes((Join-Path $voiceAssets "$name.pcm"), $pcm)
            $found = $true
            break
        }
        $offset += 8 + $size + ($size % 2)
    }
    if (-not $found -and $bytes.Length -gt 0) {
        [System.IO.File]::WriteAllBytes((Join-Path $voiceAssets "$name.pcm"), $bytes)
    }
}
$synth.Dispose()
