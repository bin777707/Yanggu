package rx;

public abstract class Subscriber<T> implements Observer<T>, Subscription {
    @Override
    public boolean isUnsubscribed() {
        return false;
    }

    @Override
    public void unsubscribe() {}

    public void add(Subscription s) {}
}
