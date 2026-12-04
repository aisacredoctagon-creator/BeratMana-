@echo off
setlocal
title Bot Kelas Berat Mana
cd /d "%~dp0.."

echo.
echo  Bot Kelas Berat Mana
echo  --------------------
echo  Memasukkan siswa bot ke ruangan, lalu menjawab soal seperti siswa sungguhan.
echo.
echo  Cara 1: buka http://localhost:5173/BeratMana-/ , klik Buat Ruangan, klik "Salin Link",
echo          tempel link di bawah, tunggu bot masuk, lalu tekan Mulai di layar guru.
echo  Cara 2: kosongkan link: bot membuat ruangan sendiri dan jadi guru.
echo.

set KODE=
set /p KODE=Link ruangan (dari Salin Link; kosong = bot buat ruangan sendiri):
set JUMLAH=30
set /p JUMLAH=Jumlah siswa bot [Enter = 30]:
set ALAMAT=http://localhost:8787
set /p ALAMAT=Alamat server [Enter = http://localhost:8787]:

rem --- server lokal belum jalan? nyalakan di jendela terpisah ---
curl -s -m 2 "%ALAMAT%/healthz" >nul 2>&1
if not errorlevel 1 goto siap
echo %ALAMAT% | findstr /i "localhost 127.0.0.1" >nul
if errorlevel 1 goto gagal
echo.
echo  Server belum jalan. Menyalakan server (jendela baru)...
start "Server Berat Mana" /D "%~dp0.." cmd /k npm run dev:all
set /a TUNGGU=0
:cek
timeout /t 1 /nobreak >nul
curl -s -m 2 "%ALAMAT%/healthz" >nul 2>&1
if not errorlevel 1 goto siap
set /a TUNGGU+=1
if %TUNGGU% LSS 30 goto cek
:gagal
echo.
echo  Server tidak bisa dihubungi di %ALAMAT%. Nyalakan dulu dengan: npm run dev:all
goto selesai

:siap
echo.
echo  Berhenti dengan Ctrl+C.
echo.
if "%KODE%"=="" goto buat
call npm run bots -- "%KODE%" -n %JUMLAH% -u %ALAMAT%
goto selesai

:buat
call npm run bots -- --create -n %JUMLAH% -u %ALAMAT%

:selesai
echo.
pause
