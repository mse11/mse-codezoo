Add-Type -AssemblyName System.Speech
$lines = Get-Content "$PSScriptRoot\en.txt"
foreach($v in "David","Zira"){ $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice("Microsoft $v Desktop")
 $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
 for($i=0;$i -lt $lines.Count;$i++){ $s.SetOutputToWaveFile("$PSScriptRoot\a\en-$($v.ToLower())-$i.wav",$fmt); $s.Speak($lines[$i]) }; $s.Dispose() }
