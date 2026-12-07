while not is_blocked():
    step(1)
turn_right()
while not item_here():
    if is_blocked():
        swing()
    else:
        step(1)
grab()
