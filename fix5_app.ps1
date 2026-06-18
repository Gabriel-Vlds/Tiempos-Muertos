$file = 'c:\Apache24\htdocs\tiempos_muertos\assets\js\app.js'
$lines = Get-Content $file -Encoding UTF8

# Linea 1069 (indice 1068 base 0) es el "}" sobrante — eliminarla
$result = $lines[0..1067] + $lines[1069..($lines.Length-1)]

[System.IO.File]::WriteAllLines($file, $result, [System.Text.UTF8Encoding]::new($false))
Write-Host "DONE: $($result.Length) lineas"
