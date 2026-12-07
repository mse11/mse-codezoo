while True:
    turn_left()
    if is_blocked():
        climb()
    turn_right()
    turn_right()
    if is_blocked():
        climb()
    turn_left()
    if is_blocked():
        break
    step(1)
