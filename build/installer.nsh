; Maelstrom VTT hosts the table for LAN and internet players, so Windows
; Firewall would ask about it the first time it hosts. The installer allows
; the installed app in, once, and the uninstaller takes the rule away again.
; (The app was called Kraken VTT: its old rule is taken away too.)
;
; Art packs: Maelstrom's character and creature art is downloaded, not
; installed. A page before the install asks which packs to get (a box each,
; Select all / Select none); after the install the ticked ones not already
; there are downloaded into Documents\Kraken VTT\Art Packs, where Maelstrom
; reads them (electron/artPacks.cjs). An update (silent, or --updated) asks
; nothing and downloads nothing: Maelstrom's start screen gets packs later.

!include nsDialogs.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include MUI2.nsh

!define ART_URL "https://github.com/krakenunbound/maelstrom-vtt/releases/download/art-packs"
!define SOUND_URL "https://github.com/krakenunbound/maelstrom-vtt/releases/download/sound-packs"

!ifndef BUILD_UNINSTALLER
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

!macro customPageAfterChangeDir
  Page custom ArtPacksShow ArtPacksLeave
  Page custom SoundPacksShow SoundPacksLeave
!macroend

Function ArtPacksShow
  ; An update (Maelstrom's own, --updated) asks nothing.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "--updated" $1
  ${ifNot} ${Errors}
    Abort
  ${endif}

  ; Detect packs already in Documents\Kraken VTT\Art Packs. If every pack is
  ; already installed, skip this page completely instead of asking again.
  StrCpy $HasMonsters 0
  StrCpy $HasFantasy 0
  StrCpy $HasScifi 0
  StrCpy $HasHorror 0
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Art Packs\Maelstrom-Art-Monsters.kpack"
    StrCpy $HasMonsters 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Art Packs\Maelstrom-Art-Fantasy-Characters.kpack"
    StrCpy $HasFantasy 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Art Packs\Maelstrom-Art-Scifi-Characters.kpack"
    StrCpy $HasScifi 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Art Packs\Maelstrom-Art-Horror-Modern-Characters.kpack"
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

  !insertmacro MUI_HEADER_TEXT "Art packs" "Optional portraits and tokens, downloaded now"
  nsDialogs::Create 1018
  Pop $ArtPage
  ${if} $ArtPage == error
    Abort
  ${endif}
  ${NSD_CreateLabel} 0 0 100% 30u "Maelstrom's character and creature art comes as art packs. Tick any missing packs to download into Documents\Kraken VTT\Art Packs. You can get any of them later from Maelstrom's start screen (Art packs)."
  Pop $0
  ${if} $HasMonsters == 1
    ${NSD_CreateCheckbox} 0 34u 100% 12u "Monsters (already installed)"
    Pop $ArtMonsters
    ${NSD_Check} $ArtMonsters
    EnableWindow $ArtMonsters 0
  ${else}
    ${NSD_CreateCheckbox} 0 34u 100% 12u "Monsters: a portrait and a token for each creature (378 MB)"
    Pop $ArtMonsters
    ${NSD_SetState} $ArtMonsters $WantMonsters
  ${endif}
  ${if} $HasFantasy == 1
    ${NSD_CreateCheckbox} 0 50u 100% 12u "Fantasy Characters (already installed)"
    Pop $ArtFantasy
    ${NSD_Check} $ArtFantasy
    EnableWindow $ArtFantasy 0
  ${else}
    ${NSD_CreateCheckbox} 0 50u 100% 12u "Fantasy Characters: races and classes for fantasy games, and people's faces (1.1 GB)"
    Pop $ArtFantasy
    ${NSD_SetState} $ArtFantasy $WantFantasy
  ${endif}
  ${if} $HasScifi == 1
    ${NSD_CreateCheckbox} 0 66u 100% 12u "Sci-fi Characters (already installed)"
    Pop $ArtScifi
    ${NSD_Check} $ArtScifi
    EnableWindow $ArtScifi 0
  ${else}
    ${NSD_CreateCheckbox} 0 66u 100% 12u "Sci-fi Characters: races and classes for science fiction games (135 MB)"
    Pop $ArtScifi
    ${NSD_SetState} $ArtScifi $WantScifi
  ${endif}
  ${if} $HasHorror == 1
    ${NSD_CreateCheckbox} 0 82u 100% 12u "Horror && Modern Characters (already installed)"
    Pop $ArtHorror
    ${NSD_Check} $ArtHorror
    EnableWindow $ArtHorror 0
  ${else}
    ${NSD_CreateCheckbox} 0 82u 100% 12u "Horror && Modern Characters: for horror and modern games (31 MB)"
    Pop $ArtHorror
    ${NSD_SetState} $ArtHorror $WantHorror
  ${endif}
  ${NSD_CreateButton} 0 102u 64u 14u "Select all"
  Pop $0
  ${NSD_OnClick} $0 ArtPacksAll
  ${NSD_CreateButton} 70u 102u 64u 14u "Select none"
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

  ; Detect sound packs already in Documents\Kraken VTT\Sound Packs. If every
  ; pack is already installed, skip this page completely instead of asking again.
  StrCpy $HasMusic 0
  StrCpy $HasAmbience 0
  StrCpy $HasSfx 0
  StrCpy $HasTriggers 0
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Sound Packs\Maelstrom-Sounds-Music.kpack"
    StrCpy $HasMusic 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Sound Packs\Maelstrom-Sounds-Ambience.kpack"
    StrCpy $HasAmbience 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Sound Packs\Maelstrom-Sounds-SFX.kpack"
    StrCpy $HasSfx 1
  ${endif}
  ${if} ${FileExists} "$PROFILE\Documents\Kraken VTT\Sound Packs\Maelstrom-Sounds-Chat-Triggers.kpack"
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
  ${NSD_CreateLabel} 0 0 100% 30u "Maelstrom's music, ambience, sound effects and chat triggers come as optional sound packs. Tick any missing packs to download into Documents\Kraken VTT\Sound Packs. You can get any of them later from Maelstrom's start screen (Sound packs)."
  Pop $0
  ${if} $HasMusic == 1
    ${NSD_CreateCheckbox} 0 34u 100% 12u "Music (already installed)"
    Pop $SoundMusic
    ${NSD_Check} $SoundMusic
    EnableWindow $SoundMusic 0
  ${else}
    ${NSD_CreateCheckbox} 0 34u 100% 12u "Music: tavern, dance, adventure and battle themes, bard songs, shanties, horror and sci-fi (240 MB)"
    Pop $SoundMusic
    ${NSD_SetState} $SoundMusic $WantMusic
  ${endif}
  ${if} $HasAmbience == 1
    ${NSD_CreateCheckbox} 0 50u 100% 12u "Ambience (already installed)"
    Pop $SoundAmbience
    ${NSD_Check} $SoundAmbience
    EnableWindow $SoundAmbience 0
  ${else}
    ${NSD_CreateCheckbox} 0 50u 100% 12u "Ambience: looping soundscapes for taverns, caves, dungeons, forests, weather and starships (19 MB)"
    Pop $SoundAmbience
    ${NSD_SetState} $SoundAmbience $WantAmbience
  ${endif}
  ${if} $HasSfx == 1
    ${NSD_CreateCheckbox} 0 66u 100% 12u "Sound Effects (already installed)"
    Pop $SoundSfx
    ${NSD_Check} $SoundSfx
    EnableWindow $SoundSfx 0
  ${else}
    ${NSD_CreateCheckbox} 0 66u 100% 12u "Sound Effects: doors, traps, treasure, horns, crowds, weather, sci-fi and NPC voices (7 MB)"
    Pop $SoundSfx
    ${NSD_SetState} $SoundSfx $WantSfx
  ${endif}
  ${if} $HasTriggers == 1
    ${NSD_CreateCheckbox} 0 82u 100% 12u "Chat Triggers (already installed)"
    Pop $SoundTriggers
    ${NSD_Check} $SoundTriggers
    EnableWindow $SoundTriggers 0
  ${else}
    ${NSD_CreateCheckbox} 0 82u 100% 12u "Chat Triggers: automatic combat sounds for weapons, armour, spells and creatures (18 MB)"
    Pop $SoundTriggers
    ${NSD_SetState} $SoundTriggers $WantTriggers
  ${endif}
  ${NSD_CreateButton} 0 102u 64u 14u "Select all"
  Pop $0
  ${NSD_OnClick} $0 SoundPacksAll
  ${NSD_CreateButton} 70u 102u 64u 14u "Select none"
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
    ${ifNot} ${FileExists} "$PROFILE\Documents\Kraken VTT\Sound Packs\${FILE}"
      DetailPrint "Downloading the ${TITLE} sound pack..."
      inetc::get /CAPTION "${TITLE} sound pack" /RESUME "" "${SOUND_URL}/${FILE}" "$PROFILE\Documents\Kraken VTT\Sound Packs\${FILE}.part" /END
      Pop $0
      ${if} $0 == "OK"
        Rename "$PROFILE\Documents\Kraken VTT\Sound Packs\${FILE}.part" "$PROFILE\Documents\Kraken VTT\Sound Packs\${FILE}"
      ${else}
        Delete "$PROFILE\Documents\Kraken VTT\Sound Packs\${FILE}.part"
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
    ${ifNot} ${FileExists} "$PROFILE\Documents\Kraken VTT\Art Packs\${FILE}"
      DetailPrint "Downloading the ${TITLE} art pack..."
      inetc::get /CAPTION "${TITLE} art pack" /RESUME "" "${ART_URL}/${FILE}" "$PROFILE\Documents\Kraken VTT\Art Packs\${FILE}.part" /END
      Pop $0
      ${if} $0 == "OK"
        Rename "$PROFILE\Documents\Kraken VTT\Art Packs\${FILE}.part" "$PROFILE\Documents\Kraken VTT\Art Packs\${FILE}"
      ${else}
        Delete "$PROFILE\Documents\Kraken VTT\Art Packs\${FILE}.part"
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
    StrCpy $PackFails ""
    CreateDirectory "$PROFILE\Documents\Kraken VTT\Art Packs"
    !insertmacro ArtPackGet $WantMonsters "Maelstrom-Art-Monsters.kpack" "Monsters"
    !insertmacro ArtPackGet $WantFantasy "Maelstrom-Art-Fantasy-Characters.kpack" "Fantasy Characters"
    !insertmacro ArtPackGet $WantScifi "Maelstrom-Art-Scifi-Characters.kpack" "Sci-fi Characters"
    !insertmacro ArtPackGet $WantHorror "Maelstrom-Art-Horror-Modern-Characters.kpack" "Horror & Modern Characters"
    CreateDirectory "$PROFILE\Documents\Kraken VTT\Sound Packs"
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
!macroend
