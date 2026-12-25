' Zapuskaet programmu ekranchika bez okna. Zovet ego avtozapusk.ps1
Set s = CreateObject("WScript.Shell")
s.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WScript.Quit s.Run("cmd /c node main.cjs --go > ""%TEMP%\claude-aula.log"" 2>&1", 0, True)
