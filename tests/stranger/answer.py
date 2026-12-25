# Runs the installer in a terminal and answers it: `look` says yes to all but the goo look, `extras` declines
# every add-on by other people as well.
import os, pty, re, sys
no = {'look': r'look', 'extras': r'look|Run it|Install '}[sys.argv[1]]
pid, fd = pty.fork()
if pid == 0:
    os.execvp('sh', ['sh', '-c', 'cat /dist/get.sh | sh'])
text = ''
while True:
    try:
        data = os.read(fd, 4096)
    except OSError:
        break
    if not data:
        break
    os.write(1, data)
    text += data.decode(errors='replace')
    if re.search(r'\[[Yy]/[Nn]\]\s*$', text):
        question = text.rstrip().splitlines()[-1]
        answer = b'n\n' if re.search(no, question) else b'y\n'
        os.write(fd, answer)
        text = ''
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
