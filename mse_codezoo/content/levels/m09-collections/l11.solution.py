side = look_around()[0]
if side == "left":
    turn_left()
if side == "right":
    turn_right()
while not item_here():
    step(1)
grab()
