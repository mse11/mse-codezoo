turns = {"ahead": 0, "right": 1, "behind": 2, "left": 3}
side = look_around()[0]
for i in range(turns[side]):
    turn_right()
while not item_here():
    step(1)
grab()
