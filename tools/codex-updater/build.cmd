@echo off
rem Builds CodexUpdater.exe with the .NET Framework 4.x compiler that ships with Windows. Nothing to install.
setlocal
cd /d "%~dp0"
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
if not exist dist mkdir dist
rem Embeds the company settings when ..\..\config.json exists, so the exe still works as a single file.
set CONFIG=
if exist ..\..\config.json set CONFIG=/resource:..\..\config.json,config.json
"%CSC%" /nologo /codepage:65001 /optimize+ /target:winexe /platform:anycpu ^
  /win32icon:..\..\assets\icon.ico %CONFIG% ^
  /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Xml.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll ^
  /out:dist\CodexUpdater.exe CodexUpdater.cs
if errorlevel 1 exit /b 1
echo dist\CodexUpdater.exe
