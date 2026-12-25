# Mo file trong tests/output bang Word va Excel that, xuat PDF de xem dan trang.
# Chay sau: node tests/run_tests.mjs --files
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot 'output'
$bad = 0
$word = New-Object -ComObject Word.Application
try {
    $word.Visible = $false
    $word.DisplayAlerts = 0
    foreach ($file in Get-ChildItem $out -Filter *.docx) {
        try {
            # OpenAndRepair = false: file sai cau truc se bao loi thay vi tu sua
            $doc = $word.Documents.Open($file.FullName, $false, $true, $false, '', '', $false, '', '', 0, 0, $false, $false)
            $doc.ExportAsFixedFormat(($file.FullName -replace '\.docx$', '.pdf'), 17)
            '{0}: mo duoc, {1} trang' -f $file.Name, $doc.ComputeStatistics(2)
            $doc.Close($false)
        } catch { $bad++; '{0}: LOI {1}' -f $file.Name, $_.Exception.Message }
    }
} finally { $word.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
$excel = New-Object -ComObject Excel.Application
try {
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    foreach ($file in Get-ChildItem $out -Filter *.xlsx) {
        try {
            $book = $excel.Workbooks.Open($file.FullName, 0, $true)
            $names = @($book.Worksheets | ForEach-Object { '{0} ({1} dong)' -f $_.Name, $_.UsedRange.Rows.Count })
            '{0}: mo duoc, {1}' -f $file.Name, ($names -join ', ')
            $book.Close($false)
        } catch { $bad++; '{0}: LOI {1}' -f $file.Name, $_.Exception.Message }
    }
} finally { $excel.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel) }
exit $bad
