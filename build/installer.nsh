!macro customInstall
  CreateShortCut "$SMPROGRAMS\Hùng HUB - Trợ lý tên miền.lnk" "$INSTDIR\HungHUB.exe" "--domain-wizard" "$INSTDIR\HungHUB.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Hùng HUB - Trợ lý tên miền.lnk"
!macroend
