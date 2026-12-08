!macro customInstall
  Delete "$SMPROGRAMS\Hùng HUB.lnk"
  Delete "$SMPROGRAMS\Hùng HUB - Trợ lý tên miền.lnk"
  CreateShortCut "$SMPROGRAMS\Photohub - Trợ lý tên miền.lnk" "$INSTDIR\HungHUB.exe" "--domain-wizard" "$INSTDIR\HungHUB.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Photohub - Trợ lý tên miền.lnk"
!macroend
