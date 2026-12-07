roar()
while not is_blocked():
    step(1)
turn_right()
roar()
while not item_here():
    step(1)
grab()
