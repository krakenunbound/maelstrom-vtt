; Maelstrom VTT Windows NSIS installer customizations:
; 1. Custom Install Location (via package.json allowToChangeInstallationDirectory: true),
;    automatically replacing any legacy "Kraken VTT" install path with "Maelstrom VTT".
; 2. Content & assets folder chooser (defaults to Documents\Maelstrom VTT, can be placed
;    on any drive, remembered in %APPDATA%\kraken-vtt\data-folder.txt) plus an explicit
;    option to remove an unregistered legacy Kraken VTT installation.
; 3. Art packs & Sound packs download pages (with generous 2-line checkbox spacing so
;    descriptions never clip), downloading straight into the chosen Content & assets folder.
; 4. Windows Firewall rule for $INSTDIR\Maelstrom VTT.exe (added on install, removed on uninstall).

!include nsDialogs.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include TextFunc.nsh
!include MUI2.nsh

!define ART_URL "https://github.com/krakenunbound/maelstrom-vtt/releases/download/art-packs"
!define SOUND_URL "https://github.com/krakenunbound/maelstrom-vtt/releases/download/sound-packs"

; electron-builder removes the application tree during updates and uninstall.
; Compare full path components (case-insensitive) so similarly named siblings work.
!macro CheckContentLocation APP CONTENT
  ${if} "${APP}" != ""
  ${andIf} "${CONTENT}" != ""
    GetFullPathName $R6 "${APP}"
    GetFullPathName $R7 "${CONTENT}"
    StrCpy $R8 $R6 1 -1
    ${if} $R8 != "\"
      StrCpy $R6 "$R6\"
    ${endif}
    StrLen $R8 $R6
    StrCpy $R7 "$R7\" $R8
    ${if} $R6 == $R7
      MessageBox MB_OK|MB_ICONSTOP "Maelstrom VTT replaces the program folder during updates. Move your content outside ${APP} and select its new location in Settings before continuing." /SD IDOK
      Abort
    ${endif}
  ${endif}
!macroend

; Return the current content folder in $R5. As in kfolders.root(), a saved
; preference wins, followed by the new Documents folder and then the old one.
!macro ReadContentFolder
  StrCpy $R5 ""
  ClearErrors
  FileOpen $R4 "$PROFILE\AppData\Roaming\kraken-vtt\data-folder.txt" r
  ${ifNot} ${Errors}
    FileRead $R4 $R5
    FileClose $R4
    ${TrimNewLines} $R5 $R5
  ${endif}
  ${if} $R5 == ""
    StrCpy $R5 "$PROFILE\Documents\Maelstrom VTT"
    ${ifNot} ${FileExists} "$R5\*.*"
    ${andIf} ${FileExists} "$PROFILE\Documents\Kraken VTT\*.*"
      StrCpy $R5 "$PROFILE\Documents\Kraken VTT"
    ${endif}
  ${endif}
  ClearErrors
!macroend

!macro customUnInit
  !insertmacro ReadContentFolder
  !insertmacro CheckContentLocation "$INSTDIR" "$R5"
!macroend

!ifndef BUILD_UNINSTALLER
!include StrFunc.nsh
${StrRep}
Var DataPage
Var DataInput
Var DataDir
Var PreviousDataDir
Var OldInstallDir
Var OldUninstaller
Var UninstallOldCheck
Var WantUninstallOld

Var ArtPage
Var ArtMonsters
Var ArtFantasy
Var ArtScifi
Var ArtHorror
Var WantMonsters
Var WantFantasy
Var WantScifi
Var WantHorror
Var HasMonsters
Var HasFantasy
Var HasScifi
Var HasHorror

Var SoundPage
Var SoundMusic
Var SoundAmbience
Var SoundSfx
Var SoundTriggers
Var WantMusic
Var WantAmbience
Var WantSfx
Var WantTriggers
Var HasMusic
Var HasAmbience
Var HasSfx
Var HasTriggers
Var PackFails

; Match electron-builder's fallback for registrations with only an uninstall string.
!macro CheckRegisteredLocation HIVE UNINSTALL
  ReadRegStr ${UNINSTALL} ${HIVE} "${UNINSTALL_REGISTRY_KEY}" UninstallString
  ReadRegStr $2 ${HIVE} "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $2 == ""
  ${andIf} ${UNINSTALL} != ""
    Push ${UNINSTALL}
    Call GetInQuotes
    Pop $2
    ${if} $2 != ""
      Push $2
      Call GetFileParent
      Pop $2
    ${endif}
  ${endif}
  !insertmacro CheckContentLocation "$2" "$DataDir"
!macroend

; Ensure default install directory uses "Maelstrom VTT" (never legacy "Kraken VTT")
; and detect any previous installation so we can offer to uninstall it cleanly.
!macro customInit
  StrCpy $OldInstallDir ""
  StrCpy $OldUninstaller ""
  StrCpy $WantUninstallOld ${BST_UNCHECKED}

  ; Registered upgrades are already handled by electron-builder. Leave its
  ; keep-data flags and shortcut/registry handling in charge of those installs.
  Call InitDataDir
  StrCpy $PreviousDataDir $DataDir
  !insertmacro CheckRegisteredLocation HKLM $0
  !insertmacro CheckRegisteredLocation HKCU $1

  ; Only offer manual cleanup for a leftover installation outside that flow.
  ${if} $0 == ""
  ${andIf} $1 == ""
  ${andIf} ${FileExists} "$PROGRAMFILES64\Kraken VTT\Uninstall Kraken VTT.exe"
    StrCpy $OldInstallDir "$PROGRAMFILES64\Kraken VTT"
    StrCpy $OldUninstaller "$OldInstallDir\Uninstall Kraken VTT.exe"
  ${endif}
  ClearErrors

  ; On interactive installs, never default $INSTDIR to legacy "Kraken VTT"
  ; or a doubled "\MaelstromVTT\Maelstrom VTT" / "\Maelstrom VTT\Maelstrom VTT" path.
  ${ifNot} ${Silent}
  ${andIfNot} ${isUpdated}
    ${StrRep} $1 "$INSTDIR" "Kraken VTT" "Maelstrom VTT"
    ${if} $1 != ""
      StrCpy $INSTDIR $1
    ${endif}
    ${StrRep} $1 "$INSTDIR" "\MaelstromVTT\Maelstrom VTT" "\Maelstrom VTT"
    ${if} $1 != ""
      StrCpy $INSTDIR $1
    ${endif}
    ${StrRep} $1 "$INSTDIR" "\Maelstrom VTT\Maelstrom VTT" "\Maelstrom VTT"
    ${if} $1 != ""
      StrCpy $INSTDIR $1
    ${endif}
  ${endif}
!macroend

; This hidden section runs before the standard install section. A legacy
; uninstaller must never run after the new files, shortcuts and keys are in place.
!macro customHeader
  Section "-Check content location"
    ; Picking a different folder in setup does not move the original files.
    !insertmacro CheckContentLocation "$INSTDIR" "$PreviousDataDir"
    !insertmacro CheckContentLocation "$INSTDIR" "$DataDir"
    ${ifNot} ${Silent}
    ${andIfNot} ${isUpdated}
    ${andIf} $WantUninstallOld == ${BST_CHECKED}
    ${andIf} $OldUninstaller != ""
    ${andIf} $OldInstallDir != $INSTDIR
    ${andIf} ${FileExists} "$OldUninstaller"
      !insertmacro CheckContentLocation "$OldInstallDir" "$PreviousDataDir"
      !insertmacro CheckContentLocation "$OldInstallDir" "$DataDir"
      DetailPrint "Removing previous installation in $OldInstallDir..."
      ClearErrors
      ExecWait '"$OldUninstaller" /S /KEEP_APP_DATA --updated _?=$OldInstallDir' $0
      ${if} ${Errors}
      ${orIf} $0 != 0
        MessageBox MB_OK|MB_ICONSTOP "The previous version could not be removed. Close it and retry, or leave it installed." /SD IDOK
        Abort
      ${endif}
    ${endif}
  SectionEnd
!macroend

!macro customPageAfterChangeDir
  Page custom DataFolderShow DataFolderLeave
  Page custom ArtPacksShow ArtPacksLeave
  Page custom SoundPacksShow SoundPacksLeave
!macroend

Function InitDataDir
  ${if} $DataDir != ""
    Return
  ${endif}
  !insertmacro ReadContentFolder
  StrCpy $DataDir $R5
FunctionEnd

Function DataFolderShow
  ; An update (Maelstrom's own, --updated) keeps the current folder without asking.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "--updated" $1
  ${ifNot} ${Errors}
    Abort
  ${endif}

  Call InitDataDir

  !insertmacro MUI_HEADER_TEXT "Content && assets folder" "Choose where Maelstrom VTT stores packs, dice, maps, art and sounds"
  nsDialogs::Create 1018
  Pop $DataPage
  ${if} $DataPage == error
    Abort
  ${endif}

  ${NSD_CreateLabel} 0 0 100% 28u "Choose where Maelstrom VTT stores Packs, Art Packs, Sound Packs, Dice, Maps, Wallpapers, Decals, GM Icons, Tokens and Portraits. You can pick any drive and change it later in Settings."
  Pop $0

  ${NSD_CreateLabel} 0 34u 100% 10u "Content && assets folder:"
  Pop $0

  ${NSD_CreateText} 0 46u 78% 14u "$DataDir"
  Pop $DataInput

  ${NSD_CreateButton} 80% 45u 20% 16u "Browse..."
  Pop $0
  ${NSD_OnClick} $0 DataFolderBrowse

  ${if} $DataDir == "$PROFILE\Documents\Kraken VTT"
    ${NSD_CreateLabel} 0 66u 100% 20u "Your existing Kraken VTT content folder is selected. Choosing a different location does not move your files."
    Pop $0
  ${elseif} ${FileExists} "$PROFILE\Documents\Kraken VTT\*.*"
    ${NSD_CreateLabel} 0 66u 74% 20u "An older Documents\Kraken VTT folder exists. Click Use existing to select it instead."
    Pop $0
    ${NSD_CreateButton} 76% 66u 24% 16u "Use existing"
    Pop $0
    ${NSD_OnClick} $0 DataFolderUseLegacy
  ${else}
    ${NSD_CreateLabel} 0 66u 100% 20u "Tip: Art packs and sound packs can take ~2 GB total. Pick another drive if you want to keep your C: drive free."
    Pop $0
  ${endif}

  ; Explicit option to uninstall any previously detected version.
  StrCpy $UninstallOldCheck 0
  ${if} $OldInstallDir != ""
    ${NSD_CreateCheckbox} 0 94u 100% 24u "Uninstall previous version found in $OldInstallDir before installing"
    Pop $UninstallOldCheck
    ${NSD_AddStyle} $UninstallOldCheck ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $UninstallOldCheck $WantUninstallOld
  ${endif}

  nsDialogs::Show
FunctionEnd

Function DataFolderBrowse
  ${NSD_GetText} $DataInput $0
  nsDialogs::SelectFolderDialog "Choose your Maelstrom VTT content and assets folder" "$0"
  Pop $1
  ${if} $1 != error
  ${andIf} $1 != ""
    StrCpy $DataDir $1
    ${NSD_SetText} $DataInput $DataDir
  ${endif}
FunctionEnd

Function DataFolderUseLegacy
  StrCpy $DataDir "$PROFILE\Documents\Kraken VTT"
  ${NSD_SetText} $DataInput $DataDir
FunctionEnd

Function DataFolderLeave
  ${NSD_GetText} $DataInput $0
  ${if} $0 != ""
    StrCpy $DataDir $0
  ${endif}
  ${if} $DataDir == ""
    Call InitDataDir
  ${endif}
  !insertmacro CheckContentLocation "$INSTDIR" "$PreviousDataDir"
  !insertmacro CheckContentLocation "$INSTDIR" "$DataDir"
  ${if} $UninstallOldCheck != 0
    ${NSD_GetState} $UninstallOldCheck $WantUninstallOld
    ${if} $WantUninstallOld == ${BST_CHECKED}
      !insertmacro CheckContentLocation "$OldInstallDir" "$PreviousDataDir"
      !insertmacro CheckContentLocation "$OldInstallDir" "$DataDir"
    ${endif}
  ${endif}
FunctionEnd

Function ArtPacksShow
  ; An update (Maelstrom's own, --updated) asks nothing.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "--updated" $1
  ${ifNot} ${Errors}
    Abort
  ${endif}

  Call InitDataDir

  ; Detect packs already in $DataDir\Art Packs. If every pack is
  ; already installed, skip this page completely instead of asking again.
  StrCpy $HasMonsters 0
  StrCpy $HasFantasy 0
  StrCpy $HasScifi 0
  StrCpy $HasHorror 0
  ${if} ${FileExists} "$DataDir\Art Packs\Maelstrom-Art-Monsters.kpack"
    StrCpy $HasMonsters 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Art Packs\Maelstrom-Art-Fantasy-Characters.kpack"
    StrCpy $HasFantasy 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Art Packs\Maelstrom-Art-Scifi-Characters.kpack"
    StrCpy $HasScifi 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Art Packs\Maelstrom-Art-Horror-Modern-Characters.kpack"
    StrCpy $HasHorror 1
  ${endif}
  ${if} $HasMonsters == 1
  ${andIf} $HasFantasy == 1
  ${andIf} $HasScifi == 1
  ${andIf} $HasHorror == 1
    StrCpy $WantMonsters 0
    StrCpy $WantFantasy 0
    StrCpy $WantScifi 0
    StrCpy $WantHorror 0
    Abort
  ${endif}

  !insertmacro MUI_HEADER_TEXT "Art packs" "Optional portraits and tokens, downloaded into your content folder"
  nsDialogs::Create 1018
  Pop $ArtPage
  ${if} $ArtPage == error
    Abort
  ${endif}
  ${NSD_CreateLabel} 0 0 100% 24u "Tick any art packs to download into $DataDir\Art Packs (you can also get them later from the start screen):"
  Pop $0
  ${if} $HasMonsters == 1
    ${NSD_CreateCheckbox} 0 28u 100% 20u "Monsters (already installed)"
    Pop $ArtMonsters
    ${NSD_AddStyle} $ArtMonsters ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $ArtMonsters
    EnableWindow $ArtMonsters 0
  ${else}
    ${NSD_CreateCheckbox} 0 28u 100% 20u "Monsters — portrait && token for each creature (378 MB)"
    Pop $ArtMonsters
    ${NSD_AddStyle} $ArtMonsters ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $ArtMonsters $WantMonsters
  ${endif}
  ${if} $HasFantasy == 1
    ${NSD_CreateCheckbox} 0 51u 100% 20u "Fantasy Characters (already installed)"
    Pop $ArtFantasy
    ${NSD_AddStyle} $ArtFantasy ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $ArtFantasy
    EnableWindow $ArtFantasy 0
  ${else}
    ${NSD_CreateCheckbox} 0 51u 100% 20u "Fantasy Characters — races, classes && portraits for fantasy games (1.1 GB)"
    Pop $ArtFantasy
    ${NSD_AddStyle} $ArtFantasy ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $ArtFantasy $WantFantasy
  ${endif}
  ${if} $HasScifi == 1
    ${NSD_CreateCheckbox} 0 74u 100% 20u "Sci-fi Characters (already installed)"
    Pop $ArtScifi
    ${NSD_AddStyle} $ArtScifi ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $ArtScifi
    EnableWindow $ArtScifi 0
  ${else}
    ${NSD_CreateCheckbox} 0 74u 100% 20u "Sci-fi Characters — races && classes for science fiction games (135 MB)"
    Pop $ArtScifi
    ${NSD_AddStyle} $ArtScifi ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $ArtScifi $WantScifi
  ${endif}
  ${if} $HasHorror == 1
    ${NSD_CreateCheckbox} 0 97u 100% 20u "Horror && Modern Characters (already installed)"
    Pop $ArtHorror
    ${NSD_AddStyle} $ArtHorror ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $ArtHorror
    EnableWindow $ArtHorror 0
  ${else}
    ${NSD_CreateCheckbox} 0 97u 100% 20u "Horror && Modern Characters — investigators && modern portraits (31 MB)"
    Pop $ArtHorror
    ${NSD_AddStyle} $ArtHorror ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $ArtHorror $WantHorror
  ${endif}
  ${NSD_CreateButton} 0 122u 64u 14u "Select all"
  Pop $0
  ${NSD_OnClick} $0 ArtPacksAll
  ${NSD_CreateButton} 70u 122u 64u 14u "Select none"
  Pop $0
  ${NSD_OnClick} $0 ArtPacksNone
  nsDialogs::Show
FunctionEnd

Function ArtPacksAll
  ${if} $HasMonsters == 0
    ${NSD_Check} $ArtMonsters
  ${endif}
  ${if} $HasFantasy == 0
    ${NSD_Check} $ArtFantasy
  ${endif}
  ${if} $HasScifi == 0
    ${NSD_Check} $ArtScifi
  ${endif}
  ${if} $HasHorror == 0
    ${NSD_Check} $ArtHorror
  ${endif}
FunctionEnd

Function ArtPacksNone
  ${if} $HasMonsters == 0
    ${NSD_Uncheck} $ArtMonsters
  ${endif}
  ${if} $HasFantasy == 0
    ${NSD_Uncheck} $ArtFantasy
  ${endif}
  ${if} $HasScifi == 0
    ${NSD_Uncheck} $ArtScifi
  ${endif}
  ${if} $HasHorror == 0
    ${NSD_Uncheck} $ArtHorror
  ${endif}
FunctionEnd

Function ArtPacksLeave
  ${if} $HasMonsters == 1
    StrCpy $WantMonsters 0
  ${else}
    ${NSD_GetState} $ArtMonsters $WantMonsters
  ${endif}
  ${if} $HasFantasy == 1
    StrCpy $WantFantasy 0
  ${else}
    ${NSD_GetState} $ArtFantasy $WantFantasy
  ${endif}
  ${if} $HasScifi == 1
    StrCpy $WantScifi 0
  ${else}
    ${NSD_GetState} $ArtScifi $WantScifi
  ${endif}
  ${if} $HasHorror == 1
    StrCpy $WantHorror 0
  ${else}
    ${NSD_GetState} $ArtHorror $WantHorror
  ${endif}
FunctionEnd

Function SoundPacksShow
  ; An update (Maelstrom's own, --updated) asks nothing.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "--updated" $1
  ${ifNot} ${Errors}
    Abort
  ${endif}

  Call InitDataDir

  ; Detect sound packs already in $DataDir\Sound Packs. If every
  ; pack is already installed, skip this page completely instead of asking again.
  StrCpy $HasMusic 0
  StrCpy $HasAmbience 0
  StrCpy $HasSfx 0
  StrCpy $HasTriggers 0
  ${if} ${FileExists} "$DataDir\Sound Packs\Maelstrom-Sounds-Music.kpack"
    StrCpy $HasMusic 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Sound Packs\Maelstrom-Sounds-Ambience.kpack"
    StrCpy $HasAmbience 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Sound Packs\Maelstrom-Sounds-SFX.kpack"
    StrCpy $HasSfx 1
  ${endif}
  ${if} ${FileExists} "$DataDir\Sound Packs\Maelstrom-Sounds-Chat-Triggers.kpack"
    StrCpy $HasTriggers 1
  ${endif}
  ${if} $HasMusic == 1
  ${andIf} $HasAmbience == 1
  ${andIf} $HasSfx == 1
  ${andIf} $HasTriggers == 1
    StrCpy $WantMusic 0
    StrCpy $WantAmbience 0
    StrCpy $WantSfx 0
    StrCpy $WantTriggers 0
    Abort
  ${endif}

  !insertmacro MUI_HEADER_TEXT "Sound packs" "Optional music, ambience, sound effects and chat triggers"
  nsDialogs::Create 1018
  Pop $SoundPage
  ${if} $SoundPage == error
    Abort
  ${endif}
  ${NSD_CreateLabel} 0 0 100% 24u "Tick any sound packs to download into $DataDir\Sound Packs (you can also get them later from the start screen):"
  Pop $0
  ${if} $HasMusic == 1
    ${NSD_CreateCheckbox} 0 28u 100% 20u "Music (already installed)"
    Pop $SoundMusic
    ${NSD_AddStyle} $SoundMusic ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $SoundMusic
    EnableWindow $SoundMusic 0
  ${else}
    ${NSD_CreateCheckbox} 0 28u 100% 20u "Music — tavern, adventure, battle, bard songs, horror && sci-fi (240 MB)"
    Pop $SoundMusic
    ${NSD_AddStyle} $SoundMusic ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $SoundMusic $WantMusic
  ${endif}
  ${if} $HasAmbience == 1
    ${NSD_CreateCheckbox} 0 51u 100% 20u "Ambience (already installed)"
    Pop $SoundAmbience
    ${NSD_AddStyle} $SoundAmbience ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $SoundAmbience
    EnableWindow $SoundAmbience 0
  ${else}
    ${NSD_CreateCheckbox} 0 51u 100% 20u "Ambience — looping taverns, dungeons, caves, weather && starships (19 MB)"
    Pop $SoundAmbience
    ${NSD_AddStyle} $SoundAmbience ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $SoundAmbience $WantAmbience
  ${endif}
  ${if} $HasSfx == 1
    ${NSD_CreateCheckbox} 0 74u 100% 20u "Sound Effects (already installed)"
    Pop $SoundSfx
    ${NSD_AddStyle} $SoundSfx ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $SoundSfx
    EnableWindow $SoundSfx 0
  ${else}
    ${NSD_CreateCheckbox} 0 74u 100% 20u "Sound Effects — doors, traps, treasure, horns, sci-fi && voices (7 MB)"
    Pop $SoundSfx
    ${NSD_AddStyle} $SoundSfx ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $SoundSfx $WantSfx
  ${endif}
  ${if} $HasTriggers == 1
    ${NSD_CreateCheckbox} 0 97u 100% 20u "Chat Triggers (already installed)"
    Pop $SoundTriggers
    ${NSD_AddStyle} $SoundTriggers ${BS_MULTILINE}|${BS_TOP}
    ${NSD_Check} $SoundTriggers
    EnableWindow $SoundTriggers 0
  ${else}
    ${NSD_CreateCheckbox} 0 97u 100% 20u "Chat Triggers — automatic sounds for weapons, spells && creatures (18 MB)"
    Pop $SoundTriggers
    ${NSD_AddStyle} $SoundTriggers ${BS_MULTILINE}|${BS_TOP}
    ${NSD_SetState} $SoundTriggers $WantTriggers
  ${endif}
  ${NSD_CreateButton} 0 122u 64u 14u "Select all"
  Pop $0
  ${NSD_OnClick} $0 SoundPacksAll
  ${NSD_CreateButton} 70u 122u 64u 14u "Select none"
  Pop $0
  ${NSD_OnClick} $0 SoundPacksNone
  nsDialogs::Show
FunctionEnd

Function SoundPacksAll
  ${if} $HasMusic == 0
    ${NSD_Check} $SoundMusic
  ${endif}
  ${if} $HasAmbience == 0
    ${NSD_Check} $SoundAmbience
  ${endif}
  ${if} $HasSfx == 0
    ${NSD_Check} $SoundSfx
  ${endif}
  ${if} $HasTriggers == 0
    ${NSD_Check} $SoundTriggers
  ${endif}
FunctionEnd

Function SoundPacksNone
  ${if} $HasMusic == 0
    ${NSD_Uncheck} $SoundMusic
  ${endif}
  ${if} $HasAmbience == 0
    ${NSD_Uncheck} $SoundAmbience
  ${endif}
  ${if} $HasSfx == 0
    ${NSD_Uncheck} $SoundSfx
  ${endif}
  ${if} $HasTriggers == 0
    ${NSD_Uncheck} $SoundTriggers
  ${endif}
FunctionEnd

Function SoundPacksLeave
  ${if} $HasMusic == 1
    StrCpy $WantMusic 0
  ${else}
    ${NSD_GetState} $SoundMusic $WantMusic
  ${endif}
  ${if} $HasAmbience == 1
    StrCpy $WantAmbience 0
  ${else}
    ${NSD_GetState} $SoundAmbience $WantAmbience
  ${endif}
  ${if} $HasSfx == 1
    StrCpy $WantSfx 0
  ${else}
    ${NSD_GetState} $SoundSfx $WantSfx
  ${endif}
  ${if} $HasTriggers == 1
    StrCpy $WantTriggers 0
  ${else}
    ${NSD_GetState} $SoundTriggers $WantTriggers
  ${endif}
FunctionEnd

; One sound pack: downloaded beside its place (.part), named when whole; one already there is kept.
!macro SoundPackGet WANT FILE TITLE
  ${if} ${WANT} == ${BST_CHECKED}
    ${ifNot} ${FileExists} "$DataDir\Sound Packs\${FILE}"
      DetailPrint "Downloading the ${TITLE} sound pack..."
      inetc::get /CAPTION "${TITLE} sound pack" /RESUME "" "${SOUND_URL}/${FILE}" "$DataDir\Sound Packs\${FILE}.part" /END
      Pop $0
      ${if} $0 == "OK"
        Rename "$DataDir\Sound Packs\${FILE}.part" "$DataDir\Sound Packs\${FILE}"
      ${else}
        Delete "$DataDir\Sound Packs\${FILE}.part"
        DetailPrint "The ${TITLE} sound pack did not download ($0). Get it later from Maelstrom's start screen."
        StrCpy $PackFails "$PackFails$\r$\n- ${TITLE} sound pack ($0)"
      ${endif}
    ${else}
      DetailPrint "The ${TITLE} sound pack is already there."
    ${endif}
  ${endif}
!macroend

; One pack: downloaded beside its place (.part), named when whole; one already there is kept.
!macro ArtPackGet WANT FILE TITLE
  ${if} ${WANT} == ${BST_CHECKED}
    ${ifNot} ${FileExists} "$DataDir\Art Packs\${FILE}"
      DetailPrint "Downloading the ${TITLE} art pack..."
      inetc::get /CAPTION "${TITLE} art pack" /RESUME "" "${ART_URL}/${FILE}" "$DataDir\Art Packs\${FILE}.part" /END
      Pop $0
      ${if} $0 == "OK"
        Rename "$DataDir\Art Packs\${FILE}.part" "$DataDir\Art Packs\${FILE}"
      ${else}
        Delete "$DataDir\Art Packs\${FILE}.part"
        DetailPrint "The ${TITLE} art pack did not download ($0). Get it later from Maelstrom's start screen."
        StrCpy $PackFails "$PackFails$\r$\n- ${TITLE} art pack ($0)"
      ${endif}
    ${else}
      DetailPrint "The ${TITLE} art pack is already there."
    ${endif}
  ${endif}
!macroend
!endif

!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kraken VTT"'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME}"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="${PRODUCT_NAME}" dir=in action=allow program="$INSTDIR\${APP_EXECUTABLE_FILENAME}" enable=yes profile=any description="Players joining your ${PRODUCT_NAME} table"'

  ${ifNot} ${Silent}
  ${andIfNot} ${isUpdated}
    Call InitDataDir
    CreateDirectory "$DataDir"
    CreateDirectory "$PROFILE\AppData\Roaming\kraken-vtt"
    FileOpen $1 "$PROFILE\AppData\Roaming\kraken-vtt\data-folder.txt" w
    FileWrite $1 "$DataDir$\r$\n"
    FileClose $1
    StrCpy $PackFails ""
    CreateDirectory "$DataDir\Art Packs"
    !insertmacro ArtPackGet $WantMonsters "Maelstrom-Art-Monsters.kpack" "Monsters"
    !insertmacro ArtPackGet $WantFantasy "Maelstrom-Art-Fantasy-Characters.kpack" "Fantasy Characters"
    !insertmacro ArtPackGet $WantScifi "Maelstrom-Art-Scifi-Characters.kpack" "Sci-fi Characters"
    !insertmacro ArtPackGet $WantHorror "Maelstrom-Art-Horror-Modern-Characters.kpack" "Horror & Modern Characters"
    CreateDirectory "$DataDir\Sound Packs"
    !insertmacro SoundPackGet $WantMusic "Maelstrom-Sounds-Music.kpack" "Music"
    !insertmacro SoundPackGet $WantAmbience "Maelstrom-Sounds-Ambience.kpack" "Ambience"
    !insertmacro SoundPackGet $WantSfx "Maelstrom-Sounds-SFX.kpack" "Sound Effects"
    !insertmacro SoundPackGet $WantTriggers "Maelstrom-Sounds-Chat-Triggers.kpack" "Chat Triggers"
    ${if} $PackFails != ""
      MessageBox MB_OK|MB_ICONEXCLAMATION "Maelstrom VTT is installed, but these packs could not be downloaded:$\r$\n$PackFails$\r$\n$\r$\nYou can download them later from Maelstrom's start screen."
    ${endif}
  ${endif}
!macroend

!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME}"'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kraken VTT"'

  ; On a real uninstall (never during an in-place --updated upgrade), scrub every
  ; registry trace and temporary updater/Chromium cache so uninstallers like Geek
  ; Uninstaller find zero leftover junk.
  ${ifNot} ${isUpdated}
    ; Remove any ghost per-user or 32-bit registry keys from older installs.
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
    SetRegView 32
    DeleteRegKey HKLM "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegKey HKLM "${INSTALL_REGISTRY_KEY}"
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
    SetRegView 64

    ; Clean Windows Shell MUI Cache, Compatibility Assistant Store & AppUserModelId traces.
    DeleteRegValue HKCU "Software\Classes\Local Settings\Software\Microsoft\Windows\Shell\MuiCache" "$INSTDIR\${APP_EXECUTABLE_FILENAME}.FriendlyAppName"
    DeleteRegValue HKCU "Software\Classes\Local Settings\Software\Microsoft\Windows\Shell\MuiCache" "$INSTDIR\${APP_EXECUTABLE_FILENAME}.ApplicationCompany"
    DeleteRegValue HKCU "Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Compatibility Assistant\Store" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    DeleteRegValue HKCU "Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Compatibility Assistant\Store" "$INSTDIR\Uninstall ${PRODUCT_NAME}.exe"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\${APP_ID}"

    ; Clean electron-updater cache & temporary Chromium caches (never touches Documents content folder).
    RMDir /r "$PROFILE\AppData\Local\kraken-vtt-updater"
    RMDir /r "$PROFILE\AppData\Local\maelstrom-vtt-updater"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\Cache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\Code Cache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\GPUCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\GPUPersistentCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\DawnGraphiteCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\DawnWebGPUCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\GrShaderCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\ShaderCache"
    RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt\Crashpad"

    ; On interactive uninstalls, offer a clean option (default No) to also remove
    ; settings & campaign data in %APPDATA%\kraken-vtt. Content packs in Documents are never touched.
    ${ifNot} ${Silent}
      ${if} ${FileExists} "$PROFILE\AppData\Roaming\kraken-vtt\*.*"
        MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also remove Maelstrom VTT settings and campaign data in AppData\Roaming\kraken-vtt?$\r$\n$\r$\n(Your packs, dice, art and sounds in your Content folder are never deleted.)" IDYES remove_appdata IDNO keep_appdata
        remove_appdata:
          RMDir /r "$PROFILE\AppData\Roaming\kraken-vtt"
        keep_appdata:
      ${endif}
    ${endif}
  ${endif}
!macroend
