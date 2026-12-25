; The language chooser opens on English, whatever language Windows uses.
; When Windows asks for admin rights the installer starts a second copy of itself: that one keeps the choice.
!macro preInit
  StrCpy $LANGUAGE 1033
  !ifndef BUILD_UNINSTALLER
    ${If} ${UAC_IsInnerInstance}
      !insertmacro UAC_AsUser_GetGlobalVar $LANGUAGE
    ${EndIf}
  !endif
!macroend

; RythMe reads this when it starts (installedLang in main.mjs): 1033 is English, 1057 is Indonesian.
!macro customInstall
  FileOpen $0 "$INSTDIR\resources\language.txt" w
  FileWrite $0 "$LANGUAGE"
  FileClose $0
  ; An update keeps the shortcuts it finds, and Windows sees no difference between "rythMe" (up to 1.3.1) and "RythMe":
  ; moving each onto itself gives it the new capital.
  Rename "$newDesktopLink" "$newDesktopLink"
  Rename "$newStartMenuLink" "$newStartMenuLink"
  ClearErrors
!macroend

; The app used to be called Lumewave. An update of it would go into "Lumewave\RythMe": put it in a "RythMe" folder next to the old one.
; The old version itself is found through the registry and removed as in any update.
!macro useNewFolderName
  StrCpy $0 $INSTDIR "" -9
  ${If} $0 == "\Lumewave"
    StrCpy $INSTDIR $INSTDIR -9
    StrCpy $INSTDIR "$INSTDIR\RythMe"
  ${EndIf}
!macroend
!macro customInit ; silent installs
  !insertmacro useNewFolderName
!macroend
!macro customPageAfterChangeDir ; a page without anything to show, passed on the way to the installation
  Page custom newFolderName
  Function newFolderName
    !insertmacro useNewFolderName
  FunctionEnd
!macroend
