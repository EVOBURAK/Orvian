@echo off
rem Roamly / Lets Travel - Expo gelistirme sunucusunu baslatir (onbellek temizlenerek).
rem Telefonda Expo Go ya da gelistirme surumuyla QR kodu okut.
cd /d "%~dp0"
title Roamly - Expo
echo Roamly baslatiliyor... (ilk acilis 1-2 dakika surebilir)
call npx expo start --clear
pause
