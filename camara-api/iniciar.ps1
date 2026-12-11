$ErrorActionPreference = 'Stop'
$cameraFolder = $PSScriptRoot
while ($true) {
    try {
        $process = Start-Process -FilePath "$cameraFolder\.venv\Scripts\python.exe" -ArgumentList @('"' + "$cameraFolder\red_local.py" + '"', '--carpeta', '"' + $cameraFolder + '"') -WindowStyle Hidden -PassThru -RedirectStandardOutput "$cameraFolder\servicio.log" -RedirectStandardError "$cameraFolder\servicio-error.log"
        $workerId = $process.Id
        while (-not $process.WaitForExit(1000)) {
            $worker = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($process.Id)" | Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -like '*red_local.py*' } | Select-Object -First 1
            if ($worker) { $workerId = $worker.ProcessId; break }
        }
        $process.WaitForExit()
        # FFmpeg no debe quedar huérfano si Python termina inesperadamente.
        Get-CimInstance Win32_Process -Filter "ParentProcessId=$workerId" | Where-Object { $_.Name -like 'ffmpeg*' -and $_.ExecutablePath -like "$cameraFolder\.venv\*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    } catch { $_.Exception.Message | Set-Content "$cameraFolder\inicio-error.log" }
    Start-Sleep -Seconds 5
}
