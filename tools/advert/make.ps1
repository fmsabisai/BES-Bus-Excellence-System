# Makes the finished films. The sound is set to the level that TV stations ask for (-23 LUFS) and to a louder one for phones (-14 LUFS).
param($Node = 'node', $FF, $Sound, $Work, $Out)
$env:FFMPEG = $FF; $env:CRF = '12'; $env:PRESET = 'veryfast'
Set-Location $PSScriptRoot
& $Node render.cjs film "$Work\wide.mp4" wide 2 50 | Select-Object -Last 1
& $Node render.cjs film "$Work\tall.mp4" tall 1 30 | Select-Object -Last 1
function Set-Level($level, $peak, $file) { # measure first, then set
  $m = (& $FF -hide_banner -nostats -i $Sound -af "loudnorm=I=${level}:TP=${peak}:LRA=11:print_format=json" -f null - 2>&1 | ForEach-Object { "$_" }) -join "`n"; $j = $m.Substring($m.LastIndexOf('{'), $m.LastIndexOf('}') - $m.LastIndexOf('{') + 1) | ConvertFrom-Json
  & $FF -y -loglevel error -i $Sound -af "loudnorm=I=${level}:TP=${peak}:LRA=11:measured_I=$($j.input_i):measured_TP=$($j.input_tp):measured_LRA=$($j.input_lra):measured_thresh=$($j.input_thresh):offset=$($j.target_offset):linear=true" -ar 48000 $file }
Set-Level -23 -2 "$Work\tv.wav"; Set-Level -14 -1 "$Work\phone.wav"
$c = '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart'
$few = '-threads', '1' # 4K needs a lot of memory: few threads and a short look ahead keep it under 1 GB
& $FF -y -loglevel error @few -i "$Work\wide.mp4" -i "$Work\tv.wav" -c:v libx264 -threads 3 -preset fast -x264-params rc-lookahead=10:ref=2 -crf 16 -profile:v high -pix_fmt yuv420p @c -c:a aac -b:a 320k -shortest "$Out\BES-advert-TV-4K.mp4"
& $FF -y -loglevel error @few -i "$Work\wide.mp4" -i "$Work\tv.wav" -vf scale=1920:1080:flags=lanczos -c:v libx264 -preset slow -crf 16 -profile:v high -pix_fmt yuv420p @c -c:a aac -b:a 320k -shortest "$Out\BES-advert-TV-Full-HD.mp4"
# The phone film goes through twice, to stay under the 16 MB that WhatsApp allows.
$v = '-c:v', 'libx264', '-preset', 'slower', '-b:v', '2350k', '-maxrate', '5000k', '-bufsize', '7000k', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-passlogfile', "$Work\pass"
& $FF -y -loglevel error -i "$Work\tall.mp4" @v -pass 1 -an -f null -
& $FF -y -loglevel error -i "$Work\tall.mp4" -i "$Work\phone.wav" @v -pass 2 @c -c:a aac -b:a 160k -shortest "$Out\BES-advert-phone.mp4"
Get-ChildItem $Out -Filter *.mp4 | ForEach-Object { "$($_.Name) $([math]::Round($_.Length / 1MB, 1)) MB" }
