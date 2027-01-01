; Custom Strata Studio NSIS Wizard UI Branding

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Strata Setup"
  !define MUI_WELCOMEPAGE_TEXT "Real-Time 3D PBR Texture Painting Studio$\r$\n$\r$\n• Paint 8K PBR textures directly in 3D & 2D UV viewports$\r$\n• Non-destructive layers, procedural fills & Smart Materials$\r$\n• Multi-part mesh hide, solo & remove outliner$\r$\n• Blender, Substance, GIF & 360° Turntable export$\r$\n$\r$\nClick Next to begin installation."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customHeader
  !define MUI_FINISHPAGE_TITLE "Strata Is Ready"
  !define MUI_FINISHPAGE_TEXT "Strata has been installed on your computer with Desktop and Start Menu shortcuts.$\r$\n$\r$\nClick Finish to close Setup and start painting."
  !define MUI_FINISHPAGE_RUN_TEXT "Launch Strata now"
!macroend
