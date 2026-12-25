# Dung Word va Excel that soan file dau vao, luu vao tests/output/office. Chay sau: node tests/run_tests.mjs --files
$ErrorActionPreference = 'Stop'
# Duong dan phai la [string] thuan: truyen thang ket qua Join-Path vao SaveAs2 thi Word treo
[string]$out = Join-Path $PSScriptRoot 'output'
[string]$dir = Join-Path $out 'office'
New-Item -ItemType Directory -Force $dir | Out-Null
$word = New-Object -ComObject Word.Application
try {
    $word.Visible = $false
    $word.DisplayAlerts = 0

    # 1. Word mo roi luu lai file cau hoi mau
    $doc = $word.Documents.Open("$out\mau_cau_hoi.docx", $false, $true)
    $doc.SaveAs2("$dir\cau_hoi_luu_lai.docx", 16)
    $doc.Close($false)

    # 2. Cau hoi danh so tu dong hai cap (1. / A.), dap an dung gach chan
    $doc = $word.Documents.Add()
    $lines = @('Two plus two?', 'three', 'four', 'five', 'six', 'Capital of France?', 'Rome', 'Madrid', 'Paris', 'London')
    $doc.Content.Text = ($lines -join "`r")
    $template = $doc.ListTemplates.Add($true)
    $template.ListLevels(1).NumberFormat = '%1.'; $template.ListLevels(1).NumberStyle = 0
    $template.ListLevels(2).NumberFormat = '%2.'; $template.ListLevels(2).NumberStyle = 3
    $doc.Content.ListFormat.ApplyListTemplate($template)
    for ($i = 1; $i -le $lines.Count; $i++) {
        $level = if (($i - 1) % 5 -eq 0) { 1 } else { 2 }
        $doc.Paragraphs($i).Range.ListFormat.ListLevelNumber = $level
    }
    foreach ($i in 3, 9) { $range = $doc.Paragraphs($i).Range; [void]$range.MoveEnd(1, -1); $range.Font.Underline = 1 }
    $doc.SaveAs2("$dir\cau_hoi_danh_so.docx", 16)
    $doc.Close($false)

    # 3. Phoi: them khung, chan trang, dinh dang giua chung ten o ({{Ngay thi}} dam nua ten)
    $doc = $word.Documents.Open("$out\mau_phoi_de.docx", $false, $true)
    $doc.Content.InsertParagraphAfter()
    $range = $doc.Paragraphs($doc.Paragraphs.Count).Range
    $range.Text = 'Date: {{Ngay thi}} / room {{Phong}}'
    $part = $doc.Range($range.Start + 9, $range.Start + 13); $part.Font.Bold = 1; $part.Font.Color = 255
    $doc.SaveAs2("$dir\phoi_luu_lai.docx", 16)
    $doc.Close($false)
} finally { $word.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) }

# 4. Excel mo roi luu lai bang cau hoi mau
$excel = New-Object -ComObject Excel.Application
try {
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $book = $excel.Workbooks.Open("$out\mau_cau_hoi.xlsx", 0, $true)
    $book.SaveAs("$dir\cau_hoi_luu_lai.xlsx", 51)
    $book.Close($false)
} finally { $excel.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel) }
Get-ChildItem $dir | ForEach-Object { '{0} {1}' -f $_.Name, $_.Length }
