import React from 'react'
import CountUp from 'react-countup';

export const Card = ({ title, value , icon: Icon }) => {
  return (
    <div className="app-surface p-5 text-left">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="text-base text-brand shrink-0" aria-hidden="true" />}
        <h2 className="text-sm font-semibold text-muted">{title}</h2>
      </div>

      <p className="mt-2 text-2xl font-bold text-ink tabular-nums">
        <CountUp
          end={value}
          duration={2.5}
          enableScrollSpy={true}
          //scrollSpyOnce={true}
        />+
      </p>
    </div>
  );
}
