-- T3 launcher. Starts Mission Control's server and opens T3 in
-- the default browser. Quitting the app stops the server, if this app started it.
-- build.sh fills in the two __PLACEHOLDERS__.
property projectDir : "__PROJECT__"
property nodeBin : "__NODE__"
property pageURL : "http://localhost:3000/beat-pulse"
property serverPID : ""
property memoryLimitMB : 24576 -- 24 GB of this Mac's 96 GB

on run
	set serverPID to "" -- properties can be saved between launches
	openBeatPulse()
end run

-- Clicking the Dock icon while the app is already running.
on reopen
	openBeatPulse()
end reopen

on idle
	return 3600
end idle

on quit
	if serverPID is not "" then
		-- Only stop it if that process is still our server.
		try
			do shell script "ps -p " & serverPID & " -o command= | grep -q next && kill " & serverPID
		end try
		set serverPID to ""
	end if
	continue quit
end quit

on isReady()
	try
		do shell script "curl -sf --max-time 30 " & pageURL & " | grep -q '<title>T3 '"
		return true
	on error
		return false
	end try
end isReady

on portInUse()
	try
		do shell script "/usr/sbin/lsof -nP -iTCP:3000 -sTCP:LISTEN >/dev/null"
		return true
	on error
		return false
	end try
end portInUse

on openBeatPulse()
	if isReady() then
		open location pageURL
		return
	end if

	set logFile to (POSIX path of (path to home folder)) & "Library/Logs/T3.log"
	if portInUse() then
		giveUp("Something is already using port 3000, but it isn't showing T3. Close that program, or check that Mission Control is on the branch that has T3.")
		return
	end if

	set nodeDir to do shell script "dirname " & quoted form of nodeBin
	-- Add to the log rather than replace it, so what happened before a crash is still there.
	do shell script "echo \"\n===== T3 started $(date '+%Y-%m-%d %H:%M:%S') =====\" >> " & quoted form of logFile
	set serverPID to do shell script "cd " & quoted form of projectDir & " && export PATH=" & quoted form of nodeDir & ":/opt/homebrew/bin:/usr/local/bin:$PATH && { nohup " & quoted form of nodeBin & " node_modules/next/dist/bin/next dev -H localhost -p 3000 >> " & quoted form of logFile & " 2>&1 < /dev/null & echo $!; }"
	startGuard()

	repeat 60 times
		delay 1
		if isReady() then
			open location pageURL
			return
		end if
		try
			do shell script "kill -0 " & serverPID
		on error
			exit repeat
		end try
	end repeat
	giveUp("T3 didn't start. Details are in " & logFile)
end openBeatPulse

-- Watches the server's memory and stops it before the Mac runs out (guard.sh).
on startGuard()
	set guardScript to (POSIX path of (path to me)) & "Contents/Resources/guard.sh"
	set guardLog to (POSIX path of (path to home folder)) & "Library/Logs/T3-memory.log"
	try
		do shell script "nohup /bin/bash " & quoted form of guardScript & " " & serverPID & " " & memoryLimitMB & " " & quoted form of guardLog & " " & quoted form of projectDir & " > /dev/null 2>&1 < /dev/null &"
	end try
end startGuard

on giveUp(msg)
	activate
	display dialog msg with title "T3" buttons {"OK"} default button "OK" with icon caution
	quit
end giveUp
