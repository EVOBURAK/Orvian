@echo off
chcp 65001 >nul
cd /d "%~dp0"
set LOG=%~dp0roamly-test-log.txt
echo Roamly test - %date% %time% > "%LOG%"
echo.
echo === 0/3 Yeni paketler kontrol ediliyor (Lordicon, Apple ile Giris, ses) ===
echo === 0/3 PAKETLER === >> "%LOG%"
call npx expo install lottie-react-native expo-apple-authentication expo-secure-store expo-crypto expo-speech expo-keep-awake >> "%LOG%" 2>&1
if errorlevel 1 (echo    Paket kurulumu HATALI - internet baglantisini kontrol et.) else (echo    Paketler hazir.)
echo.
echo === 1/3 Tip kontrolu (TypeScript) ===
echo === 1/3 TIP KONTROLU === >> "%LOG%"
call npx tsc --noEmit >> "%LOG%" 2>&1
if errorlevel 1 (echo    Tip hatalari var, kayit dosyasina yazildi.) else (echo    Tip kontrolu temiz.)
echo.
echo === 2/3 Paketleme testi (iOS ve Android) - birkac dakika surebilir ===
echo === 2/3 PAKETLEME iOS === >> "%LOG%"
call npx expo export --platform ios --output-dir "%TEMP%\roamly-export-test" >> "%LOG%" 2>&1
if errorlevel 1 (echo    iOS paketleme HATALI.) else (echo    iOS paketleme basarili.)
echo === 2/3 PAKETLEME ANDROID === >> "%LOG%"
call npx expo export --platform android --output-dir "%TEMP%\roamly-export-test" >> "%LOG%" 2>&1
if errorlevel 1 (echo    Android paketleme HATALI.) else (echo    Android paketleme basarili.)
echo === BITTI === >> "%LOG%"
echo.
echo Sonuclar: roamly-test-log.txt  (Claude bu dosyayi okuyacak)
echo.
echo === 3/3 Expo baslatiliyor: telefonda Expo Go ile QR kodu okut ===
call npx expo start -c
pause
