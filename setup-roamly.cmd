@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo === Roamly: yeni paketler kuruluyor (bir kez yeterli) ===
echo  - lottie-react-native        : Lordicon animasyonlu ikonlari
echo  - expo-apple-authentication  : Apple ile Giris
echo  - expo-secure-store          : sifre ozetlerini guvenli depoda saklama
echo  - expo-crypto                : sifre ozeti
echo  - expo-speech                : sesli rehber, cep sozlugu ve sesli navigasyon
echo  - expo-keep-awake            : navigasyonda ekran kapanmasin
echo.
call npx expo install lottie-react-native expo-apple-authentication expo-secure-store expo-crypto expo-speech expo-keep-awake
if errorlevel 1 (
  echo.
  echo  Kurulum HATALI. Internet baglantini kontrol edip tekrar calistir.
) else (
  echo.
  echo  Kurulum tamam. Simdi test-roamly.cmd ile test edebilirsin.
)
echo.
pause
