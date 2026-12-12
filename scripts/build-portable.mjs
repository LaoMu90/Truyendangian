import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const releaseRoot = path.join(rootDir, 'release');
const portableName = 'LangCuoiShorts-Windows-Portable';
const portableDir = path.join(releaseRoot, portableName);
const zipPath = path.join(releaseRoot, `${portableName}.zip`);

function run(cmd, args, cwd = rootDir) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

console.log('[1/4] Building frontend (Vite)...');
run('npx', ['vite', 'build']);

console.log('[2/4] Bundling portable server (esbuild)...');
fs.rmSync(portableDir, { recursive: true, force: true });
fs.mkdirSync(path.join(portableDir, 'app'), { recursive: true });
fs.mkdirSync(path.join(portableDir, 'bin'), { recursive: true });

run('npx', [
  'esbuild',
  'server.ts',
  '--bundle',
  '--platform=node',
  '--target=node20',
  '--format=cjs',
  '--minify',
  '--external:vite',
  '--legal-comments=eof',
  `--outfile=${path.join(portableDir, 'app', 'server.cjs')}`,
]);

console.log('[3/4] Copying dist assets & Windows Portable launchers...');
fs.cpSync(path.join(rootDir, 'dist'), path.join(portableDir, 'app', 'dist'), {
  recursive: true,
  force: true,
});

// Optimize copied background JPEGs in the portable bundle to keep download size compact (~4-5 MB)
const portableImagesDir = path.join(portableDir, 'app', 'dist', 'src', 'assets', 'images');
if (fs.existsSync(portableImagesDir)) {
  try {
    execFileSync(
      'python3',
      [
        '-c',
        `import glob, os
from PIL import Image
for p in glob.glob(os.path.join(${JSON.stringify(portableImagesDir)}, '*.jpg')):
    im = Image.open(p).convert('RGB')
    im.thumbnail((1080, 1920), Image.Resampling.LANCZOS)
    im.save(p, 'JPEG', quality=82, optimize=True, progressive=True)
`,
      ],
      { stdio: 'ignore' }
    );
  } catch {
    // Skip optimization if Pillow is unavailable
  }
}

const batContent = `@echo off\r
chcp 65001 >nul\r
title Lang Cuoi Shorts Studio (Portable)\r
setlocal\r
\r
set "ROOT_DIR=%~dp0"\r
if "%ROOT_DIR:~-1%"=="\\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"\r
\r
echo ============================================================\r
echo   LANG CUOI SHORTS - BAN CHAY DI DONG (WINDOWS PORTABLE)\r
echo ============================================================\r
echo.\r
\r
if exist "%ROOT_DIR%\\bin\\ensure-runtime.ps1" (\r
  powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT_DIR%\\bin\\ensure-runtime.ps1"\r
  if errorlevel 1 (\r
    echo.\r
    echo [LOI] Khong the chuan bi moi truong Node.js. Vui long kiem tra ket noi mang.\r
    pause\r
    exit /b 1\r
  )\r
)\r
\r
set "NODE_BIN=node"\r
if exist "%ROOT_DIR%\\bin\\node.exe" set "NODE_BIN=%ROOT_DIR%\\bin\\node.exe"\r
\r
set "NODE_ENV=production"\r
set "APP_ROOT=%ROOT_DIR%\\app"\r
set "APP_DATA_DIR=%ROOT_DIR%\\data"\r
if exist "%ROOT_DIR%\\bin\\ffmpeg.exe" set "FFMPEG_PATH=%ROOT_DIR%\\bin\\ffmpeg.exe"\r
set "HOST=127.0.0.1"\r
set "PORT=3000"\r
set "OPEN_BROWSER=true"\r
\r
echo Dang khoi dong may chu cuc bo...\r
echo Trinh duyet se tu dong mo khi ung dung san sang.\r
echo (Giu cua so nay mo trong khi su dung. Dong cua so de tat app.)\r
echo.\r
\r
"%NODE_BIN%" "%ROOT_DIR%\\app\\server.cjs"\r
set "EXIT_CODE=%ERRORLEVEL%"\r
if not "%EXIT_CODE%"=="0" (\r
  echo.\r
  echo [LOI] Ung dung dung dot ngot voi ma loi %EXIT_CODE%.\r
  pause\r
)\r
endlocal\r
`;

const ps1Content = `$ErrorActionPreference = "Stop"\r
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12\r
\r
$BinDir = Split-Path -Parent $MyInvocation.MyCommand.Path\r
$NodeExe = Join-Path $BinDir "node.exe"\r
$FfmpegExe = Join-Path $BinDir "ffmpeg.exe"\r
\r
function Test-SystemNode20Plus {\r
  $cmd = Get-Command node -ErrorAction SilentlyContinue\r
  if (-not $cmd) { return $false }\r
  try {\r
    $ver = (& node -v).Trim()\r
    if ($ver -match "^v(\\d+)\\.") {\r
      return ([int]$Matches[1]) -ge 20\r
    }\r
  } catch {}\r
  return $false\r
}\r
\r
if (-not ((Test-Path $NodeExe) -and ((Get-Item $NodeExe).Length -gt 10000000)) -and -not (Test-SystemNode20Plus)) {\r
  Write-Host "[1/2] Dang tai Node.js Portable (v22.14.0) lan dau (~80MB)..." -ForegroundColor Cyan\r
  $part = "$NodeExe.part"\r
  Invoke-WebRequest -Uri "https://nodejs.org/dist/v22.14.0/win-x64/node.exe" -OutFile $part -UseBasicParsing\r
  Move-Item -Force $part $NodeExe\r
  Write-Host "      Da tai xong Node.js Portable!" -ForegroundColor Green\r
}\r
\r
$hasSysFfmpeg = [bool](Get-Command ffmpeg -ErrorAction SilentlyContinue)\r
if (-not ((Test-Path $FfmpegExe) -and ((Get-Item $FfmpegExe).Length -gt 10000000)) -and -not $hasSysFfmpeg) {\r
  try {\r
    Write-Host "[2/2] Dang tai FFmpeg Portable cho chuc nang xuat MP4 (~28MB)..." -ForegroundColor Cyan\r
    $gzPath = "$FfmpegExe.gz"\r
    $part = "$FfmpegExe.part"\r
    Invoke-WebRequest -Uri "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz" -OutFile $gzPath -UseBasicParsing\r
    $inStream = [System.IO.File]::OpenRead($gzPath)\r
    $gzStream = New-Object System.IO.Compression.GZipStream($inStream, [System.IO.Compression.CompressionMode]::Decompress)\r
    $outStream = [System.IO.File]::Create($part)\r
    $gzStream.CopyTo($outStream)\r
    $outStream.Close()\r
    $gzStream.Close()\r
    $inStream.Close()\r
    Remove-Item -Force $gzPath -ErrorAction SilentlyContinue\r
    Move-Item -Force $part $FfmpegExe\r
    Write-Host "      Da tai xong FFmpeg Portable!" -ForegroundColor Green\r
  } catch {\r
    Write-Host "[Canh bao] Khong tai duoc FFmpeg tu dong. App van chay binh thuong, chi can FFmpeg khi xuat MP4." -ForegroundColor Yellow\r
  }\r
}\r
`;

const guideContent = `HƯỚNG DẪN CHẠY Làng Cười Shorts (BẢN PORTABLE WINDOWS)\r
============================================================\r
\r
1. Giải nén toàn bộ thư mục này ra một ổ đĩa bất kỳ\r
   (ví dụ: D:\\LangCuoiShorts-Windows-Portable).\r
   Lưu ý: KHÔNG chạy trực tiếp bên trong file .zip chưa giải nén.\r
\r
2. Nhấp đúp chuột vào file: Chay-LangCuoiShorts.bat\r
   - Nếu máy bạn đã có Node.js 20+ và FFmpeg: ứng dụng mở ngay lập tức.\r
   - Nếu máy chưa cài Node.js / FFmpeg: lần chạy đầu tiên sẽ tự động tải bản\r
     Portable vào thư mục bin\\ (chỉ tải 1 lần duy nhất, không cần cài đặt).\r
   - Trình duyệt sẽ tự động mở tại http://localhost:3000 (hoặc cổng kế tiếp nếu 3000 bận).\r
   - Nếu Windows SmartScreen hiện cảnh báo, chọn "More info" -> "Run anyway".\r
\r
3. Nhập API Key ngay trên giao diện ứng dụng:\r
   - Nhấn nút "Nhập API Key" ở góc trên bên phải màn hình.\r
   - Hỗ trợ cả "Google Gemini chính chủ" lẫn "Proxy bên thứ 3 chuẩn OpenAI /v1" (ví dụ Starimg).\r
   - Với Starimg: chọn nút nhanh "Starimg (ai.starimg.ru/v1)", dán API Key sk-star-...,\r
     nhấn "Tải danh sách model" để chọn model đang hoạt động (khuyên dùng gemini-4-hydrogen\r
     hoặc gemini-3.8-flash), nhấn "Test kết nối AI", sau đó nhấn "Lưu cấu hình".\r
   - Mẹo: Bạn cũng có thể dán trực tiếp cả đoạn .env vào ô API Key để app tự tách.\r
   - Cấu hình được lưu cục bộ ngay trong thư mục: data\\api-config.json\r
\r
4. Ghi chú về giọng đọc AI (TTS):\r
   - Các proxy bên thứ 3 (như starimg) chỉ hỗ trợ tạo văn bản/kịch bản, chưa hỗ trợ Gemini TTS.\r
   - Để dùng giọng đọc AI miền Bắc tự động, mở mục "Cài đặt nâng cao" trong cửa sổ API Key\r
     và dán thêm 1 Google AI Studio API Key vào ô "TTS API Key riêng" (để trống TTS Base URL).\r
\r
5. Tắt ứng dụng:\r
   - Chỉ cần đóng cửa sổ dòng lệnh đen (hoặc nhấn Ctrl+C).\r
`;

fs.writeFileSync(path.join(portableDir, 'Chay-LangCuoiShorts.bat'), batContent, 'utf8');
fs.writeFileSync(path.join(portableDir, 'bin', 'ensure-runtime.ps1'), ps1Content, 'utf8');
fs.writeFileSync(path.join(portableDir, 'HUONG_DAN_CHAY.txt'), guideContent, 'utf8');

console.log('[4/4] Zipping portable package...');
fs.rmSync(zipPath, { force: true });
run('zip', ['-r', '-q', `${portableName}.zip`, portableName], releaseRoot);
console.log(`Built portable package: ${zipPath}`);
