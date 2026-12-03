while not item_here():
    if is_blocked():
        push()
    else:
        step(1)
grab()
