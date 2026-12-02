Unicode true
!include "MUI2.nsh"
Name "Almaktab"
OutFile "dist/Almaktab-Setup-0.1.3.exe"
InstallDir "$LOCALAPPDATA\Programs\Almaktab"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ABORTWARNING
!define MUI_ICON "build/icon.ico"
!define MUI_UNICON "build/icon.ico"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Almaktab.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"
Section "Install"
  nsExec::Exec 'taskkill /IM Almaktab.exe /F'
  SetOutPath "$INSTDIR"
  File /r "dist/win-unpacked/*.*"
  File "build/icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\المكتب.lnk" "$INSTDIR\Almaktab.exe" "" "$INSTDIR\icon.ico" 0
  Delete "$DESKTOP\Almaktab.lnk"
  Delete "$SMPROGRAMS\Almaktab.lnk"
  CreateShortcut "$DESKTOP\المكتب.lnk" "$INSTDIR\Almaktab.exe" "" "$INSTDIR\icon.ico" 0
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "DisplayName" "Almaktab"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "DisplayVersion" "0.1.3"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "Publisher" "Mustafa Abd"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab" "NoModify" 1
SectionEnd
Section "Uninstall"
  nsExec::Exec 'taskkill /IM Almaktab.exe /F'
  Delete "$SMPROGRAMS\المكتب.lnk"
  Delete "$DESKTOP\المكتب.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Almaktab"
SectionEnd
